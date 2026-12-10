import * as THREE from 'three';
import { BRANCH, JOBS, NAMES, MONSTER, COMPANION, rng, pick } from '../v26/content26.js';
import { Meet28 } from '../v28/meet28.js';
import { P29, GOALS, GOAL_JOBS, TRAITS, GOAL_TRAITS, SIT, HOW, LINES, SAY } from './content29.js';
import { UI29 } from './ui29.js';
import * as sfx from '../v27/sfx27.js';

// P29(gem P05 · 가설 H02@2): 스스로 사는 NPC.
// 사람(7명)은 3일 내내 맵에 산다. 삶의 목표 → 계획(단계) → 행동. 배고픔·어울림·두려움이 계획 사이에 끼어든다.
// 상황은 미리 두지 않는다: 행동이 서로 부딪혀 생긴 것을 '상황'으로 이름 붙여 보여 준다.
// 전투·화로·동료·빌드·밤은 v28(Meet28)을 그대로 쓴다.
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const KEEP = new Set(['eat', 'chop', 'craft', 'build', 'forage', 'revive', 'chat', 'brawl', 'raid', 'farewell', 'leave', 'steal', 'recruit', 'askAlly', 'heal', 'gather', 'open', 'buy', 'sell', 'hunt', 'goHome']);
const clampMap = (v, h) => Math.max(-h, Math.min(h, v));

export class Life29 extends Meet28 {
  baseParams() { return P29; }
  makeUI() { return new UI29(this); }
  introText() { return '1일 · 이 땅에 일곱 사람이 저마다의 목표를 품고 살고 있다'; }

  // ───────── 세계 ─────────
  genWorld() {
    super.genWorld();
    const r = rng(this.gameSeed + 77);
    const H = this.p.mapHalf - 4;
    const free = (x, z, min = 2.4) => Math.hypot(x, z) > this.p.lightR + 3
      && !this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < min)
      && !(this.props || []).some((o) => Math.hypot(o.x - x, o.z - z) < min);
    this.props = [];
    const place = (n, make) => {
      const out = [];
      let tries = 0;
      while (out.length < n && tries++ < 4000) {
        const x = (r() * 2 - 1) * H;
        const z = (r() * 2 - 1) * H;
        if (!free(x, z)) continue;
        const o = make(x, z, out.length);
        out.push(o);
        this.props.push(o);
      }
      return out;
    };
    // 열매 덤불
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3c6a3a, roughness: 0.95, flatShading: true });
    const berryM = new THREE.MeshStandardMaterial({ color: 0xd8343e, emissive: 0x500810, roughness: 0.4 });
    this.bushes = place(this.p.berryBushes, (x, z) => {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 + r() * 0.2, 0), leaf);
        b.position.set((r() - 0.5) * 0.7, 0.45, (r() - 0.5) * 0.7);
        b.castShadow = true;
        g.add(b);
      }
      const berries = [];
      for (let i = 0; i < this.p.berryMax; i++) {
        const be = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), berryM);
        const a = (i / this.p.berryMax) * Math.PI * 2;
        be.position.set(Math.cos(a) * 0.55, 0.75, Math.sin(a) * 0.55);
        g.add(be);
        berries.push(be);
      }
      g.position.set(x, 0, z);
      this.scene.add(g);
      return { kind: 'bush', x, z, n: this.p.berryMax, t: 0, mesh: g, berries };
    });
    // 약초
    const stemM = new THREE.MeshStandardMaterial({ color: 0x4a8a4a });
    const flowerM = new THREE.MeshStandardMaterial({ color: 0xc8b0ff, emissive: 0x6a4ac0, emissiveIntensity: 0.6 });
    this.herbs = place(this.p.herbs, (x, z) => {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 4), stemM);
        st.position.set((i - 1) * 0.18, 0.25, (r() - 0.5) * 0.2);
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), flowerM);
        fl.position.set(st.position.x, 0.52, st.position.z);
        g.add(st, fl);
      }
      g.position.set(x, 0, z);
      this.scene.add(g);
      return { kind: 'herb', x, z, ok: true, t: 0, mesh: g };
    });
    // 상자
    const woodM = new THREE.MeshStandardMaterial({ color: 0x6a4428, roughness: 0.9 });
    const bandM = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.6, roughness: 0.35 });
    this.chests = place(this.p.chests, (x, z) => {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), woodM);
      box.position.y = 0.25;
      box.castShadow = true;
      const lid = new THREE.Group();
      const lm = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.62), woodM);
      lm.position.set(0, 0.09, 0.31);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.64), bandM);
      band.position.set(0, 0.09, 0.31);
      lid.add(lm, band);
      lid.position.set(0, 0.5, -0.31);
      g.add(box, lid);
      g.position.set(x, 0, z);
      g.rotation.y = r() * 6;
      this.scene.add(g);
      return { kind: 'chest', x, z, open: false, gold: 2 + Math.floor(r() * 3), mesh: g, lid };
    });
    // 늑대왕의 굴
    const a = r() * Math.PI * 2;
    this.den = { x: Math.cos(a) * (this.p.mapHalf - 9), z: Math.sin(a) * (this.p.mapHalf - 9) };
    const dg = new THREE.Group();
    const rockM = new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: 0.9, flatShading: true });
    for (let i = 0; i < 9; i++) {
      const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + r() * 0.8, 0), rockM);
      const aa = (i / 9) * Math.PI * 2;
      rk.position.set(Math.cos(aa) * 4.5, 0.4, Math.sin(aa) * 4.5);
      rk.castShadow = true;
      dg.add(rk);
    }
    const bones = new THREE.Mesh(new THREE.CircleGeometry(3.6, 24), new THREE.MeshBasicMaterial({ color: 0x1a1418, transparent: true, opacity: 0.7, depthWrite: false }));
    bones.rotation.x = -Math.PI / 2;
    bones.position.y = 0.03;
    dg.add(bones);
    dg.position.set(this.den.x, 0, this.den.z);
    this.scene.add(dg);
    // 사슴
    this.deer = [];
    for (let i = 0; i < this.p.deer; i++) this.addDeer(r);
    this.huts = [];
    this.iconTex = new Map();
  }

  addDeer(r = Math.random) {
    let x; let z;
    for (let k = 0; k < 50; k++) {
      x = (r() * 2 - 1) * (this.p.mapHalf - 5);
      z = (r() * 2 - 1) * (this.p.mapHalf - 5);
      if (Math.hypot(x, z) > this.p.lightR + 8) break;
    }
    const g = new THREE.Group();
    const dm = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.9, flatShading: true });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 1.2), dm);
    body.position.y = 0.85;
    body.castShadow = true;
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.6, 0.25), dm);
    neck.position.set(0, 1.25, 0.55);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.42), dm);
    head.position.set(0, 1.55, 0.72);
    const antM = new THREE.MeshStandardMaterial({ color: 0xe8dcc0 });
    for (const sx of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.45, 4), antM);
      ant.position.set(sx * 0.1, 1.85, 0.66);
      ant.rotation.z = sx * -0.4;
      g.add(ant);
    }
    for (const [lx, lz] of [[-0.2, -0.45], [0.2, -0.45], [-0.2, 0.45], [0.2, 0.45]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.1), dm);
      leg.position.set(lx, 0.3, lz);
      g.add(leg);
    }
    g.add(body, neck, head);
    g.position.set(x, 0, z);
    this.scene.add(g);
    const d = { x, z, hp: this.p.deerHp, mesh: g, mat: dm, tx: x, tz: z, t: 0, face: 0, flash: 0 };
    this.deer.push(d);
    return d;
  }

  tex(emoji) {
    if (this.iconTex.has(emoji)) return this.iconTex.get(emoji);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(14,14,26,0.78)';
    x.beginPath(); x.arc(64, 64, 54, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(255,255,255,0.35)';
    x.lineWidth = 4;
    x.stroke();
    x.font = '66px "Segoe UI Emoji","Apple Color Emoji",sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(emoji, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.iconTex.set(emoji, t);
    return t;
  }

  // ───────── 사람 ─────────
  makePeople() {
    const r = rng(this.gameSeed + 31);
    const goals = ['settle', 'revenge', 'wealth', 'heal', 'home', 'gang'];
    for (let i = goals.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [goals[i], goals[j]] = [goals[j], goals[i]]; }
    while (goals.length < this.p.npcCount) goals.push(pick(r, ['settle', 'wealth', 'home', 'heal']));
    const names = [...NAMES];
    const base = r() * Math.PI * 2;
    this.npcs = goals.map((goal, i) => {
      const tr = pick(r, GOAL_TRAITS[goal] || Object.keys(TRAITS));
      const jobId = pick(r, GOAL_JOBS[goal]);
      const job = JOBS.find((j) => j.id === jobId);
      const name = names.splice(Math.floor(r() * names.length), 1)[0];
      let a = base + (i / goals.length) * Math.PI * 2 + (r() - 0.5) * 0.4;
      const d = 20 + r() * 14;
      let hx = Math.cos(a) * d;
      let hz = Math.sin(a) * d;
      if (Math.hypot(hx - this.den.x, hz - this.den.z) < 20) { a += Math.PI * 0.35; hx = Math.cos(a) * d; hz = Math.sin(a) * d; }
      return {
        id: `n${i}`, name, persona: tr, trait: TRAITS[tr], job, branch: job.branch, goal,
        x: hx, z: hz, home: { x: hx, z: hz }, face: 0,
        hp: this.p.npcHp, maxHp: this.p.npcHp, alive: true, left: false, joined: false, down: false, downT: 0,
        needs: { hunger: 15 + r() * 35, social: r() * 40 },
        inv: { wood: 0, food: Math.floor(r() * 2), herb: 0, gold: goal === 'wealth' ? 1 : Math.floor(r() * 3) },
        rel: { player: 0 }, weapon: 0, gang: null, met: false, known: false,
        act: { type: 'wander' }, thought: '', icon: '', cd: 0, think: r(), offer: null, flags: {}, prog: 0,
      };
    });
    for (const n of this.npcs) this.npcMesh(n);
  }

  npcMesh(n) {
    const g = this.person(new THREE.Color(BRANCH[n.branch].color).lerp(new THREE.Color(0xb0b0b0), 0.55).getHex(), 1.6, n.trait.cloak);
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex('💭'), depthTest: false, transparent: true }));
    icon.scale.set(1.05, 1.05, 1);
    icon.position.y = 2.75;
    icon.renderOrder = 10;
    g.add(icon);
    g.userData.icon = icon;
    if (n.goal === 'gang' || n.goal === 'revenge') {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.9), new THREE.MeshStandardMaterial({ color: 0xb0b6c0, metalness: 0.7, roughness: 0.3 }));
      blade.position.set(0.42, 0.9, 0.4);
      g.add(blade);
      g.userData.blade = blade;
    }
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 5), new THREE.MeshStandardMaterial({ color: 0x8a6a42 }));
    spear.position.set(-0.42, 1.0, 0.1);
    spear.rotation.x = 0.25;
    spear.visible = false;
    g.add(spear);
    g.userData.spear = spear;
    g.position.set(n.x, 0, n.z);
    this.scene.add(g);
    n.mesh = g;
    // 야영지
    const camp = new THREE.Group();
    const logM = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 });
    for (let i = 0; i < 3; i++) {
      const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.8, 5), logM);
      lg.rotation.z = Math.PI / 2;
      lg.rotation.y = (i / 3) * Math.PI;
      lg.position.y = 0.08;
      camp.add(lg);
    }
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 6), new THREE.MeshBasicMaterial({ color: 0xff8a3a }));
    fire.position.y = 0.3;
    camp.add(fire);
    const tent = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.4, 4), new THREE.MeshStandardMaterial({ color: n.trait.cloak, roughness: 0.95, flatShading: true }));
    tent.position.set(1.4, 0.7, 0.4);
    tent.castShadow = true;
    camp.add(tent);
    camp.position.set(n.home.x, 0, n.home.z);
    this.scene.add(camp);
    camp.userData.fire = fire;
    n.camp = camp;
  }

  setIcon(n, e) {
    if (n.icon === e) return;
    n.icon = e;
    n.mesh.userData.icon.material.map = this.tex(e);
    n.mesh.userData.icon.material.needsUpdate = true;
  }

  live() { return this.npcs.filter((n) => n.alive && !n.left && !n.joined); }

  // 말풍선: key는 SAY의 경로(예: 'mono.chop'), 없으면 그대로 글로 쓴다
  say(n, key, vars = {}, sec = 3.2) {
    if (!n || !n.alive || n.joined || n.left) return;
    let text = key;
    const t = key.split('.').reduce((o, k) => o?.[k], SAY);
    if (t) {
      const arr = t[n.persona] || t.all;
      if (!arr) return;
      text = arr[Math.floor(Math.random() * arr.length)];
    }
    text = text.replace('{o}', vars.o || '').replace('{g}', vars.g || '');
    n.bubble = { text, t: sec, max: sec };
    n.monoT = Math.max(n.monoT || 0, 6);
  }

  // 상황: 행동에서 생긴 일. 가까이 있거나 나에게 온 것만 '만난 상황'이다
  sit(kind, n, text, opt = {}) {
    const pl = this.s.player;
    const near = opt.direct || (n && dist(n, pl) < this.p.seeR) || (opt.at && dist(opt.at, pl) < this.p.seeR);
    const item = { t: this.clock, day: this.s.day, kind, who: n?.name, text, near: !!near };
    this.news.push(item);
    if (near) {
      this.sitSeen.add(kind);
      if (n && !n.met) this.meet(n);
    }
    this.ev('sit', { kind, who: n?.id, near: !!near });
    if (near || opt.alarm) this.ui.news(item, opt.alarm && !near);
    if (opt.alarm) this.ui.alarm29(SIT[kind].icon, text);
  }

  meet(n) {
    n.met = true;
    this.seen.add(n.id);
    this.ev('seen', { who: n.id });
  }

  how(n, kind, method, outcome) {
    this.res.push({ day: this.s.day, kind, job: n?.job?.name || '', who: n?.name || '', method, outcome });
    this.ev('how', { kind, method, outcome });
  }

  relTo(n, who, dv) {
    n.rel[who] = Math.max(-100, Math.min(100, (n.rel[who] || 0) + dv));
  }

  offer(n, kind, text, opts) {
    n.offer = { kind, text, opts, until: this.clock + this.p.offerTime };
    this.say(n, text.replace(/^"|"$/g, ''), {}, 5);
    this.sit(kind, n, `${n.name}: ${text}`, { direct: dist(n, this.s.player) < 25 });
    sfx.talk();
    this.ui.render();
  }

  // ───────── 하루 ─────────
  startDay(d) {
    const s = this.s;
    s.day = d;
    s.phase = 'day';
    s.t = 0;
    s.gain = { courage: 0, guard: 0, purify: 0 };
    s.avoided = [];
    s.food = s.food ?? 1;
    s.herb = s.herb ?? 0;
    s.gold = s.gold ?? 0;
    this.encs = [];
    if (!this.npcs) {
      this.news = [];
      this.sitSeen = new Set();
      this.deaths = 0;
      this.packT = 10;
      this.makePeople();
      this.alpha = this.spawn('alpha', this.den.x, this.den.z);
    }
    for (const n of this.live()) { n.shelter = false; n.flags.shelterAsked = false; }
    // 사슴은 새벽마다 채운다
    while (this.deer.length < this.p.deer) this.addDeer();
    this.dawnSnap = this.snapshot();
    this.ev('day', { npcs: this.live().map((n) => `${n.goal}:${n.persona}`) });
    this.ui.render();
  }

  snapshot() {
    const strip = (n) => { const { mesh, camp, act, hostileM, ...o } = n; return { ...o, act: { type: 'wander' } }; };
    return JSON.stringify({
      s: this.s,
      npcs: this.npcs.map(strip),
      bushes: this.bushes.map((b) => b.n),
      herbs: this.herbs.map((h) => h.ok),
      chests: this.chests.map((c) => c.open),
      huts: this.huts.map((h) => ({ x: h.x, z: h.z, owner: h.owner, wood: h.wood })),
      alphaHp: this.alpha && !this.alpha.dead ? this.alpha.hp : 0,
      news: this.news.length,
      seen: [...this.seen],
      sitSeen: [...this.sitSeen],
      deaths: this.deaths,
      res: this.res.length,
    });
  }

  restartDay() {
    const d = this.s.day;
    const snap = JSON.parse(this.dawnSnap);
    for (const m of this.monsters) this.scene.remove(m.mesh);
    this.monsters = [];
    for (const sh of this.shadows) this.scene.remove(sh.mesh);
    this.shadows = [];
    for (const mk of this.dirMarkers || []) this.scene.remove(mk);
    this.dirMarkers = [];
    this.spawnQueue = [];
    for (const n of this.npcs) { this.scene.remove(n.mesh); this.scene.remove(n.camp); }
    for (const h of this.huts) this.scene.remove(h.mesh);
    this.huts = [];
    this.s = snap.s;
    this.npcs = snap.npcs;
    for (const n of this.npcs) { n.trait = TRAITS[n.persona]; this.npcMesh(n); n.icon = ''; if (!n.alive || n.left || n.joined) { n.mesh.visible = false; } if (!n.alive) n.camp.visible = false; }
    this.bushes.forEach((b, i) => { b.n = snap.bushes[i]; b.berries.forEach((be, k) => { be.visible = k < b.n; }); });
    this.herbs.forEach((h, i) => { h.ok = snap.herbs[i]; h.mesh.visible = h.ok; });
    this.chests.forEach((c, i) => { c.open = snap.chests[i]; c.lid.rotation.x = c.open ? -1.9 : 0; });
    for (const h of snap.huts) this.buildHut(h.owner, h.x, h.z, true);
    if (snap.alphaHp > 0) { this.alpha = this.spawn('alpha', this.den.x, this.den.z); this.alpha.hp = snap.alphaHp; } else this.alpha = { dead: true };
    this.news.length = snap.news;
    this.seen = new Set(snap.seen);
    this.sitSeen = new Set(snap.sitSeen);
    this.deaths = snap.deaths;
    this.res.length = snap.res;
    this.restarts++;
    this.syncMeshes();
    this.startDay(d);
    this.paused = false;
    this.fx.ring(0, 0, 0xb59cf0, 20, 1.2);
    sfx.rewind(1);
    this.ui.rewindFx();
    this.ui.toast(`${d}일 새벽부터 다시 · 사람들은 그날 새벽의 모습으로 돌아갔다`, 3.5);
    this.ev('restart', { day: d });
  }

  toDusk() {
    super.toDusk();
    // 나를 믿는 사람, 겁 많은 사람은 화로 곁에서 밤을 나고 싶어 한다
    for (const n of this.live()) {
      if (n.hostile || n.gang) continue;
      const hasHut = this.huts.some((h) => h.owner === n.id);
      if (hasHut) continue;
      if (n.rel.player >= 15 || (n.persona === 'timid' && n.rel.player >= 0)) {
        n.flags.shelterAsked = true;
        this.offer(n, 'shelter', '"오늘 밤 화로 곁에 머물러도 될까? 대신 같이 싸울게."', [
          { k: 'yes', label: '🏕 받아 준다', desc: '밤새 화로 곁에서 함께 싸운다', c: '#ffb347' },
          { k: 'no', label: '거절한다', desc: '자기 야영지로 돌아간다 · 관계가 나빠진다', c: '#aab3c6' },
        ]);
      }
    }
  }

  toNight() {
    super.toNight();
    // 밤 마물 일부는 바깥에서 자는 사람을 노린다
    const outside = this.live().filter((n) => !n.shelter && !n.hostile && !this.huts.some((h) => h.owner === n.id));
    if (!outside.length) return;
    for (const q of this.spawnQueue) {
      if (q.type === 'bandit' || Math.random() > this.p.nightCampRaid) continue;
      q.camp = pick(Math.random, outside).id;
    }
  }

  dawn() {
    const s = this.s;
    for (const m of [...this.monsters]) { if (m.type === 'alpha') continue; this.scene.remove(m.mesh); }
    this.monsters = this.monsters.filter((m) => m.type === 'alpha');
    for (const mk of this.dirMarkers || []) this.scene.remove(mk);
    this.dirMarkers = [];
    for (const n of this.live()) if (n.hostileM) this.unBandit(n, false);
    if (s.day >= this.p.days) { this.finish('done'); return; }
    for (const c of s.comps) if (c.down) { c.down = false; c.hp = COMPANION[c.branch].hp / 2; }
    s.hearthHp = this.p.hearthHp;
    s.player.hp = this.p.playerHp;
    for (const b of this.bushes) { b.n = this.p.berryMax; b.berries.forEach((be) => { be.visible = true; }); }
    this.startDay(s.day + 1);
    sfx.dawn();
    const gone = this.npcs.filter((n) => !n.alive).length;
    this.ui.toast(`${s.day}일 새벽 · ${this.live().length}명이 살아 있다${gone ? ` · ✝ ${gone}명` : ''}`, 3.5);
  }

  // ───────── 마물 ─────────
  spawn(type, x, z, opt = {}) {
    if (type !== 'alpha') { const m0 = super.spawn(type, x, z, opt); if (opt.camp) m0.camp = opt.camp; return m0; }
    const m = super.spawn('wolf', x, z, opt);
    m.type = 'alpha';
    m.def = { ...MONSTER.wolf, name: '늑대왕', hp: this.p.alphaHp, dmg: this.p.alphaDmg, speed: 4.6, cd: 1.3, r: 0.9, color: 0x3a3a44 };
    m.hp = this.p.alphaHp;
    m.mesh.scale.setScalar(1.9);
    m.mat.color.setHex(0x3a3a44);
    return m;
  }

  hurtMonster(m, dmg, byMe) {
    if (byMe && m.type === 'alpha') m.hitByMe = true;
    if (byMe) m.lastMeT = this.clock;
    const wasAlive = m.hp > 0;
    super.hurtMonster(m, dmg, byMe);
    if (wasAlive && m.hp <= 0 && m.type === 'alpha') this.alphaDown(m);
    if (byMe) for (const n of this.live()) if (n.act.type === 'fight' && n.act.m === m) n.flags.savedBy = this.clock;
  }

  alphaDown(m) {
    m.dead = true;
    this.fx.pillar(m.x, m.z, 0xffa040, 18, 1.6);
    sfx.build('courage');
    const rv = this.live().find((n) => n.goal === 'revenge');
    this.sit('hunt', rv, `늑대왕이 쓰러졌다${m.hitByMe ? ' — 내 칼이 닿았다' : ''}`, { at: m, alarm: true });
    if (rv) {
      rv.prog = 1;
      if (m.hitByMe) { this.relTo(rv, 'player', 40); rv.flags.avenged = 'player'; }
    }
  }

  // NPC를 도적(마물)으로 바꾼다: 싸우면 굴복시킬 수 있다
  makeBandit(n, why) {
    if (n.hostileM) return;
    n.hostile = true;
    n.mesh.visible = false;
    const m = this.spawn('bandit', n.x, n.z, { banditOf: n });
    m.def = { ...m.def, hp: Math.max(60, n.hp * 1.6), dmg: this.p.npcDmg + 4 + (n.weapon ? 4 : 0) };
    m.hp = m.def.hp;
    m.mesh.position.set(n.x, 0, n.z);
    n.hostileM = m;
    this.ui.toast(`⚔ ${n.name}: ${LINES[n.persona].angry} (${why})`, 3);
  }

  unBandit(n, back = true) {
    const m = n.hostileM;
    if (m) { this.scene.remove(m.mesh); this.monsters = this.monsters.filter((o) => o !== m); n.x = m.x; n.z = m.z; }
    n.hostileM = null;
    n.hostile = false;
    n.mesh.visible = true;
    if (!back) n.act = { type: 'goHome' };
  }

  banditYield(m) {
    const n = m.banditOf;
    if (!n || !n.id) return super.banditYield(m);
    this.unBandit(n);
    n.hp = n.maxHp * 0.3;
    n.flags.yielded = true;
    const byMe = this.clock - (m.lastMeT || -99) < 4;
    if (n.gang === n.id) for (const o of this.live()) if (o.gang === n.id && o !== n) { o.gang = null; if (o.hostileM) this.unBandit(o); if (byMe) this.relTo(o, 'player', 5); }
    n.gang = null;
    if (!byMe) {
      n.act = { type: 'goHome' };
      this.sit('brawl', n, `${n.name}가 얻어맞고 무리에서 떨어져 달아났다`);
      return;
    }
    this.fx.ring(n.x, n.z, 0xffffff, 4, 0.6);
    sfx.hit(true);
    this.ui.choice({
      eyebrow: `⚔ ${n.trait.name} ${n.name} · ${n.job.name}(${BRANCH[n.branch].name})`, color: '#e0507a',
      title: '무릎을 꿇었다', text: `"…졌다." ${n.rel.player < -40 ? '눈빛엔 아직 원한이 남아 있다.' : '고개를 떨군다.'}`,
      opts: [
        { k: 'join', label: '◆ 동료로 들인다', desc: '다친 채 합류한다', c: BRANCH[n.branch].css },
        { k: 'spare', label: '살려 보낸다', desc: '관계가 조금 나아진다', c: '#aab3c6' },
      ],
    }, {
      join: () => { n.injured = true; this.joinNpc(n, HOW.subdue); },
      spare: () => { this.relTo(n, 'player', 15); this.how(n, 'raid', HOW.spare, '살려 보냄'); n.act = { type: 'goHome' }; },
    });
  }

  updateMonsters(dt) {
    // 낮 마물: 들판을 떠돌며 사람·사슴을 노린다
    const s = this.s;
    const live = this.live().filter((n) => !n.down && !n.hostile);
    for (const m of this.monsters) {
      if (m.type === 'alpha') {
        const near = [...live, s.player].map((o) => ({ o, d: dist(o, m) })).filter((x) => x.d < this.p.denGuard && dist(x.o, this.den) < this.p.denGuard + 4).sort((a, b) => a.d - b.d)[0];
        m.huntT = near ? near.o : null;
      } else if (m.pack || m.camp) {
        let best = null;
        for (const n of live) { const d = dist(n, m); if ((m.camp ? n.id === m.camp : d < 16) && (!best || d < best.d)) best = { n, d }; }
        m.huntT = best ? best.n : null;
      }
    }
    super.updateMonsters(dt);
    // super가 화로로 끌고 간 것을 사람 쪽으로 되돌린다
    const pl = s.player;
    for (const m of this.monsters) {
      if (m.px == null || m.banditOf) continue;
      // 나·동료가 가까우면 v28 그대로(나를 노린다)
      if (dist(m, pl) < 6 || s.comps.some((c) => !c.down && dist(c, m) < 4)) continue;
      const t = m.huntT;
      if (!t && !m.pack && m.type !== 'alpha') continue;
      if (m.type === 'alpha' && !t) { this.moveM(m, this.den.x, this.den.z, dt, 0.6); continue; }
      if (!t) { if (m.pack) { if (!m.roam || dist(m, m.roam) < 2) m.roam = { x: clampMap(m.x + (Math.random() - 0.5) * 30, this.p.mapHalf - 3), z: clampMap(m.z + (Math.random() - 0.5) * 30, this.p.mapHalf - 3) }; this.moveM(m, m.roam.x, m.roam.z, dt, 0.5); } continue; }
      const d = dist(m, t);
      if (t === pl) {
        if (d > m.def.r + 0.9) this.moveM(m, t.x, t.z, dt, 1);
        else if (m.cd <= 0) { m.cd = m.def.cd; m.lunge = 0.15; this.hurtPlayer(m.def.dmg); }
        continue;
      }
      if (d > m.def.r + 0.9) this.moveM(m, t.x, t.z, dt, 1);
      else if (m.cd <= 0) {
        m.cd = m.def.cd;
        m.lunge = 0.15;
        this.hurtNpc(t, m.def.dmg, m);
      }
    }
  }

  moveM(m, x, z, dt, k) {
    // super가 이번 프레임에 움직인 만큼 되돌리고 원하는 곳으로 간다
    if (m.px != null) { m.x = m.px; m.z = m.pz; }
    const dx = x - m.x;
    const dz = z - m.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.3) { const st = Math.min(d, m.def.speed * k * dt); m.x += (dx / d) * st; m.z += (dz / d) * st; m.walk = true; }
    m.mesh.position.x = m.x;
    m.mesh.position.z = m.z;
    m.mesh.rotation.y = -Math.atan2(dz, dx) + Math.PI / 2;
  }

  update(dt) {
    const live = !this.paused && this.stop <= 0 && this.s && !this.over;
    if (live) for (const m of this.monsters) { m.px = m.x; m.pz = m.z; }
    super.update(dt);
    if (!live || this.paused || this.over) return;
    const s = this.s;
    if (s.phase === 'day') {
      this.packT -= dt;
      const dayM = this.monsters.filter((m) => m.pack).length;
      if (this.packT <= 0 && dayM < this.p.dayMonsterCap) {
        this.packT = this.p.dayPackEvery;
        const pl = s.player;
        let x; let z;
        for (let k = 0; k < 40; k++) {
          x = (Math.random() * 2 - 1) * (this.p.mapHalf - 4);
          z = (Math.random() * 2 - 1) * (this.p.mapHalf - 4);
          if (Math.hypot(x - pl.x, z - pl.z) > 24 && Math.hypot(x, z) > this.p.lightR + 10) break;
        }
        const n = this.p.dayPackSize + (s.day >= 2 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const m = this.spawn(s.day >= 2 && i === 0 ? 'goblin' : 'wolf', x + (i - 1) * 1.5, z + 1.2 * i);
          m.pack = true;
        }
      }
    }
    this.updateDeer(dt);
    this.updateWorld(dt);
    this.updateNpcs(dt);
  }

  updateWorld(dt) {
    for (const b of this.bushes) {
      if (b.n >= this.p.berryMax) continue;
      b.t += dt;
      if (b.t > this.p.berryRegrow) { b.t = 0; b.n++; b.berries.forEach((be, k) => { be.visible = k < b.n; }); }
    }
    for (const h of this.herbs) {
      if (h.ok) continue;
      h.t += dt;
      if (h.t > this.p.herbRegrow) { h.t = 0; h.ok = true; h.mesh.visible = true; }
    }
  }

  updateDeer(dt) {
    const pl = this.s.player;
    for (const d of this.deer) {
      d.t -= dt;
      d.flash = Math.max(0, d.flash - dt);
      let threat = dist(d, pl) < 6 ? pl : null;
      for (const n of this.live()) if (!threat && dist(n, d) < 4.5) threat = n;
      for (const m of this.monsters) if (!threat && dist(m, d) < 6) threat = m;
      let sp = 1.4;
      if (threat) {
        const a = Math.atan2(d.z - threat.z, d.x - threat.x);
        d.tx = d.x + Math.cos(a) * 6;
        d.tz = d.z + Math.sin(a) * 6;
        sp = 5.2;
      } else if (d.t <= 0) {
        d.t = 3 + Math.random() * 5;
        d.tx = clampMap(d.x + (Math.random() - 0.5) * 14, this.p.mapHalf - 3);
        d.tz = clampMap(d.z + (Math.random() - 0.5) * 14, this.p.mapHalf - 3);
        if (Math.hypot(d.tx, d.tz) < this.p.lightR + 4) { d.tx *= 1.6; d.tz *= 1.6; }
      }
      const dx = d.tx - d.x;
      const dz = d.tz - d.z;
      const l = Math.hypot(dx, dz);
      d.walk = l > 0.3;
      if (d.walk) {
        d.x = clampMap(d.x + (dx / l) * Math.min(l, sp * dt), this.p.mapHalf - 2);
        d.z = clampMap(d.z + (dz / l) * Math.min(l, sp * dt), this.p.mapHalf - 2);
        d.face = Math.atan2(dx, dz);
      }
      d.mesh.position.set(d.x, d.walk ? Math.abs(Math.sin(this.clock * (sp > 2 ? 14 : 7) + d.z)) * 0.12 : 0, d.z);
      d.mesh.rotation.y = d.face;
      d.mat.emissive.setHex(d.flash > 0 ? 0xffffff : 0);
    }
  }

  hurtDeer(d, dmg, by) {
    d.hp -= dmg;
    d.flash = 0.1;
    this.fx.hit(d.x, d.z, 0x9a6a3a);
    if (d.hp > 0) return false;
    this.scene.remove(d.mesh);
    this.deer = this.deer.filter((o) => o !== d);
    this.fx.emit(14, { x: d.x, z: d.z, y: 0.8, color: 0xffd27a, speed: 3, up: 3, life: 0.6, size: 0.35 });
    if (by === 'player') { this.s.food += 2; sfx.wood(); this.ui.float(d.x, 2, d.z, '🍖+2', '#ffd27a'); this.ui.render(); } else if (by) {
      by.inv.food += 2;
      // 내가 노리던 사슴을 다른 사람이 잡았다 — 사냥감 다툼
      const rival = this.live().find((o) => o !== by && o.act.type === 'hunt' && o.act.d === d);
      if (rival) { this.say(rival, 'rivalDeer'); this.relTo(rival, by.id, -15); this.relTo(by, rival.id, -5); this.sit('quarrel', by, `${rival.name}: "그 사슴은 내가 먼저 봤어!" — ${by.name}가 사냥감을 채 갔다`); }
    }
    return true;
  }

  slash() {
    const P = this.player;
    const ready = P.slashCd <= 0 && !this.over;
    super.slash();
    if (!ready) return;
    const pl = this.s.player;
    const ang = Math.atan2(P.dirZ, P.dirX);
    for (const d of [...this.deer]) {
      const dx = d.x - pl.x;
      const dz = d.z - pl.z;
      const l = Math.hypot(dx, dz);
      if (l > this.p.slashRange + 0.6) continue;
      let da = Math.atan2(dz, dx) - ang;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > this.p.slashArc / 2 + 0.25) continue;
      this.hurtDeer(d, this.p.slashDmg, 'player');
    }
  }

  // ───────── NPC 갱신 ─────────
  hurtNpc(n, dmg, by) {
    if (!n.alive || n.down) return;
    n.hp -= dmg;
    n.hitT = 0;
    this.fx.hit(n.x, n.z, 0xff6a6a);
    if (n.hp > 0) return;
    n.hp = 0;
    n.down = true;
    n.downT = 0;
    n.act = { type: 'down' };
    n.mesh.rotation.z = Math.PI / 2;
    sfx.hurt();
    this.say(n, 'down', {}, 4);
    this.sit('down', n, `🩸 ${n.name}(${n.job.name})가 쓰러졌다 — ${this.p.bleedOut}초 안에 일으켜야 한다`, { alarm: true });
    for (const m of this.monsters) if (m.huntT === n) m.huntT = null;
  }

  npcDie(n, why) {
    n.alive = false;
    n.down = false;
    this.deaths++;
    n.mesh.visible = false;
    n.camp.userData.fire.visible = false;
    this.fx.kill(n.x, n.z, 0xff3a3a);
    sfx.farewell();
    this.sit('death', n, `✝ ${n.name}(${n.job.name})가 ${why}`, { alarm: true });
    // 남은 사람들의 마음: 친했던 이는 슬퍼한다
    for (const o of this.live()) if ((o.rel[n.id] || 0) > 20) o.flags.grief = this.clock;
    if (n.gang === n.id) for (const o of this.live()) if (o.gang === n.id) { o.gang = null; if (o.hostileM) this.unBandit(o); }
    this.ui.render();
  }

  reviveNpc(n, byWho) {
    n.down = false;
    n.hp = n.maxHp * 0.45;
    n.mesh.rotation.z = 0;
    n.act = { type: 'wander' };
    this.fx.ring(n.x, n.z, 0x6fe08a, 3, 0.6);
    sfx.purify();
    if (byWho === 'player') {
      this.relTo(n, 'player', this.p.relSave);
      this.how(n, 'down', HOW.revive, '일어남');
      this.sit('healed', n, `${n.name}: ${LINES[n.persona].thanks}`, { direct: true });
    } else if (byWho) {
      this.relTo(n, byWho.id, 30);
      this.sit('healed', byWho, `${byWho.name}가 쓰러진 ${n.name}를 일으켰다`);
    }
  }

  nearestFoe(n, r) {
    let best = null;
    for (const m of this.monsters) {
      if (m.banditOf === n) continue;
      if (m.type === 'alpha' && n.act.type !== 'goDen' && dist(m, n) > 6) continue;
      const d = dist(m, n);
      if (d < r && (!best || d < best.d)) best = { m, d };
    }
    return best?.m || null;
  }

  updateNpcs(dt) {
    const s = this.s;
    const pl = s.player;
    for (const n of this.npcs) {
      if (!n.alive || n.left || n.joined) continue;
      if (n.hostileM) { n.x = n.hostileM.x; n.z = n.hostileM.z; continue; }
      n.cd = Math.max(0, n.cd - dt);
      n.hitT = (n.hitT ?? 9) + dt;
      if (n.flags.stoleT && this.clock - n.flags.stoleT > 40) n.flags.stoleT = 0;
      if (n.flags.recruitT && n.goal === 'revenge' && this.clock - n.flags.recruitT > 30) n.flags.recruitT = 0;
      if (n.flags.grief && this.clock - n.flags.grief > 90) n.flags.grief = 0;
      if (n.offer && this.clock > n.offer.until) this.expireOffer(n);
      if (!n.met && dist(n, pl) < 12) { this.meet(n); sfx.talk(); this.ui.render(); }
      if (n.bubble) { n.bubble.t -= dt; if (n.bubble.t <= 0) n.bubble = null; }
      if (n.pendingSay) { n.pendingSay.t -= dt; if (n.pendingSay.t <= 0) { this.say(n, n.pendingSay.key); n.pendingSay = null; } }
      if (!n.down) this.chatter(n, dt);
      if (n.down) {
        n.downT += dt;
        this.setIcon(n, '🩸');
        n.thought = `쓰러짐 · ${Math.ceil(this.p.bleedOut - n.downT)}초`;
        if (n.downT > this.p.bleedOut) this.npcDie(n, '쓰러진 채 숨을 거두었다');
        continue;
      }
      n.needs.hunger = Math.min(100, n.needs.hunger + this.p.hungerRate * dt);
      n.needs.social = Math.min(100, n.needs.social + this.p.socialRate * dt * (0.4 + n.trait.kind));
      if (n.hitT > 4 && n.hp < n.maxHp) n.hp = Math.min(n.maxHp, n.hp + 1.5 * dt * (this.inLight(n.x, n.z) ? 3 : 1));
      n.think -= dt;
      if (n.think <= 0) { n.think = 0.35 + Math.random() * 0.15; this.decide(n); }
      this.doAct(n, dt);
      n.mesh.position.set(n.x, n.walk ? Math.abs(Math.sin(this.clock * 10 + n.z)) * 0.07 : 0, n.z);
      n.mesh.rotation.y = n.face;
      const atk = (n.atkT ?? 9) < 0.2 ? Math.sin((n.atkT / 0.2) * Math.PI) * 0.4 : 0;
      n.atkT = (n.atkT ?? 9) + dt;
      n.mesh.rotation.x = atk;
      n.mesh.userData.icon.position.y = 2.75 + Math.sin(this.clock * 3 + n.x) * 0.1;
      n.mesh.userData.spear.visible = n.weapon > 0;
    }
  }

  // 혼잣말 · 나에게 건네는 인사
  chatter(n, dt) {
    const pl = this.s.player;
    const d = dist(n, pl);
    if (n.bubble) return;
    if (d < 5 && n.met && this.clock - (n.greetT || -99) > 45) {
      const key = n.needs.hunger > this.p.starveAt ? 'greet.hungry' : n.rel.player > 15 ? 'greet.good' : n.rel.player < -15 ? 'greet.bad' : null;
      n.greetT = this.clock;
      if (key) { this.say(n, key); return; }
    }
    n.monoT = (n.monoT ?? 4 + Math.random() * 10) - dt;
    if (n.monoT > 0 || d > 26) return;
    n.monoT = 10 + Math.random() * 14;
    const t = n.act.type;
    const key = n.needs.hunger > this.p.eatAt ? 'mono.hungry' : n.flags.grief ? 'mono.grief' : SAY.mono[t] ? `mono.${t}` : (t === 'wander' || t === 'wait') ? 'mono.wander' : null;
    if (key) this.say(n, key);
  }

  // 욕구 → 위험 → 밤 → 계획 순으로 무엇을 할지 고른다
  decide(n) {
    const s = this.s;
    const night = s.phase !== 'day';
    const foe = this.nearestFoe(n, this.p.sightFoe);
    if (foe) {
      const weak = n.hp / n.maxHp < this.p.fleeHp || n.trait.brave < 0.3;
      if (weak) n.act = { type: 'flee', m: foe };
      else n.act = { type: 'fight', m: foe };
      if (!n.flags.alarmT || this.clock - n.flags.alarmT > 25) {
        n.flags.alarmT = this.clock;
        n.flags.savedBy = 0;
        n.flags.attackHp = n.hp;
        this.say(n, weak ? 'flee' : 'fight', {}, 2.5);
        this.sit('attacked', n, weak ? `🆘 ${n.name}(${n.job.name})가 마물에게 쫓긴다!` : `${n.name}(${n.job.name})가 마물과 싸운다`, { alarm: weak || n.hp < n.maxHp * 0.6 });
      }
      return;
    }
    if (n.flags.alarmT && n.flags.savedBy && this.clock - n.flags.savedBy < 10) {
      // 내가 도와 마물을 쫓았다
      if (n.flags.thanked !== n.flags.alarmT) {
        n.flags.thanked = n.flags.alarmT;
        this.relTo(n, 'player', 18);
        this.how(n, 'attacked', HOW.fightAlong, '함께 쫓음');
        this.sit('gift', n, `${n.name}: ${LINES[n.persona].thanks}`, { direct: true });
      }
    }
    // 화로 곁에 머물기로 했다
    if (night && n.shelter) { n.act = { type: 'shelter' }; return; }
    if (night && n.offer?.kind === 'shelter') {
      const ang = Math.atan2(n.home.z, n.home.x);
      n.act = { type: 'wait', x: Math.cos(ang) * (this.p.lightR + 1.5), z: Math.sin(ang) * (this.p.lightR + 1.5), text: '화로 곁에 머물게 해 달라고 기다린다', icon: '🏕' };
      return;
    }
    if (night) {
      const hut = this.huts.find((h) => h.owner === n.id);
      n.act = { type: 'rest', x: hut ? hut.x + 1.5 : n.home.x + 0.8, z: hut ? hut.z : n.home.z + 0.8 };
      return;
    }
    // 하던 일은 마저 한다(위험·밤이 아니면)
    if (KEEP.has(n.act.type) && this.clock - (n.act.t0 ?? this.clock) < 20) {
      if (n.act.type !== 'chat' || !n.act.passive || (n.act.o.act.type === 'chat' && n.act.o.act.o === n)) return;
    }
    // 복수를 함께하기로 한 이는 따라간다
    if (n.allyOf) {
      const L = this.npcs.find((o) => o.id === n.allyOf);
      if (L && L.alive && !L.joined && !L.left && L.act.type === 'goDen') { n.act = { type: 'follow', o: L }; return; }
      if (!L || !L.alive || L.joined || L.left) n.allyOf = null;
    }
    // 무리의 졸개는 두목을 따른다
    if (n.gang && n.gang !== n.id) {
      const boss = this.npcs.find((o) => o.id === n.gang);
      if (!boss || !boss.alive || boss.left || boss.joined) { n.gang = null; } else if (n.needs.hunger < this.p.starveAt) {
        n.act = { type: 'follow', o: boss };
        return;
      }
    }
    // 배고픔
    if (n.needs.hunger > this.p.eatAt) {
      if (n.inv.food > 0) { n.act = { type: 'eat', t: 0 }; return; }
      if (n.needs.hunger > this.p.starveAt) {
        const victim = this.live().find((o) => o !== n && o.inv.food > 0 && !o.hostile && o.gang !== n.gang && dist(o, n) < 30);
        if (victim && (n.trait.greed > 0.6 || (n.trait.pride > 0.6 && n.trait.kind < 0.4))) { n.act = { type: 'steal', o: victim, what: 'food' }; return; }
        const seller = this.live().find((o) => o !== n && o.goal === 'wealth' && o.inv.food > 0 && n.inv.gold > 0);
        if (seller) { n.act = { type: 'buy', o: seller }; return; }
        if (!n.flags.begged && n.met && !n.offer) {
          n.flags.begged = true;
          this.offer(n, 'starving', `"배가 고파 쓰러질 것 같아… 먹을 것 좀 나눠 줄 수 있어?"`, [
            { k: 'give', label: '🍖 1 준다', desc: '관계가 크게 좋아진다', c: '#ffd27a', need: 'food' },
            { k: 'no', label: '거절한다', desc: '굶주린 채 떠난다', c: '#aab3c6' },
          ]);
        }
      }
      const deer = n.trait.brave > 0.45 ? this.nearestOf(this.deer, n, 28) : null;
      if (deer) { n.act = { type: 'hunt', d: deer }; return; }
      const bush = this.nearestOf(this.bushes.filter((b) => b.n > 0), n, 60);
      if (bush) { n.act = { type: 'forage', b: bush }; return; }
    }
    // 쓰러진 사람이 보이면(다정하거나 돌보는 사람)
    const fallen = this.live().find((o) => o.down && dist(o, n) < 22);
    if (fallen && (n.goal === 'heal' || n.trait.kind > 0.7) && !n.gang) { n.act = { type: 'revive', o: fallen }; return; }
    // 어울림
    if (n.needs.social > this.p.chatAt && !n.gang) {
      const o = this.live().filter((x) => x !== n && !x.down && !x.hostile && x.act.type !== 'fight' && x.act.type !== 'flee' && (n.rel[x.id] || 0) > -40)
        .sort((a, b) => dist(a, n) - dist(b, n))[0];
      if (o && dist(o, n) < 40) { n.act = { type: 'chat', o, t: 0 }; return; }
    }
    this.plan(n);
  }

  nearestOf(list, n, r) {
    let best = null;
    for (const o of list) { const d = dist(o, n); if (d < r && (!best || d < best.d)) best = { o, d }; }
    return best?.o || null;
  }

  goalDone(n, text) {
    if (n.flags.goalDone) return;
    n.flags.goalDone = true;
    this.fx.pillar(n.x, n.z, 0xffe08a, 14, 1.4);
    sfx.gem(n.branch);
    this.sit('goal', n, `✨ ${n.name}: ${text}`, { alarm: dist(n, this.s.player) < 40 });
    this.say(n, text.replace(/^"|"$/g, ''), {}, 5);
    if (n.rel.player > 20) this.relTo(n, 'player', 10);
  }

  // 목표 → 계획: 지금 단계에 맞는 행동을 고른다
  plan(n) {
    const p = this.p;
    const s = this.s;
    const tree = () => { const t = this.nearestOf(this.trees, n, 60); return t ? { type: 'chop', tr: t, t: 0 } : { type: 'wander' }; };
    switch (n.goal) {
      case 'settle': {
        const hut = this.huts.find((h) => h.owner === n.id);
        if (hut) { n.act = { type: 'tend', x: hut.x, z: hut.z }; return; }
        if (n.inv.wood < p.hutWood) {
          if (!n.flags.askedWood && n.met && s.t > 45 && !n.offer && n.inv.wood < p.hutWood - 2) {
            n.flags.askedWood = true;
            this.offer(n, 'ask', `"오두막을 지으려는데 나무가 모자라. 🪵3만 나눠 줄 수 있을까?"`, [
              { k: 'give', label: '🪵3 준다', desc: '오두막이 빨리 선다 · 관계가 좋아진다', c: '#d9a066', need: 'wood3' },
              { k: 'no', label: '거절한다', desc: '혼자 천천히 모은다', c: '#aab3c6' },
            ]);
          }
          n.act = tree();
          return;
        }
        if (!n.site) { const a = Math.atan2(n.home.z, n.home.x) + (Math.random() - 0.5) * 0.4; n.site = { x: Math.cos(a) * (p.lightR + 2.5), z: Math.sin(a) * (p.lightR + 2.5) }; }
        n.act = { type: 'build', t: n.act.type === 'build' ? n.act.t : 0 };
        return;
      }
      case 'revenge': {
        if (!this.alpha || this.alpha.dead) { this.goalDone(n, n.flags.avenged === 'player' ? '"가족의 원수를 갚았다… 네 덕이다. 이제 네 곁에서 칼을 쓰겠다."' : '"원수는 쓰러졌다. 이제야 잠들 수 있겠어."'); n.act = { type: 'tend', x: n.home.x, z: n.home.z }; return; }
        if (!n.weapon) {
          if (n.inv.wood < p.spearWood) { n.act = tree(); return; }
          n.act = { type: 'craft', t: n.act.type === 'craft' ? n.act.t : 0 };
          return;
        }
        if (!n.flags.askedAlly && n.met && !n.offer) {
          n.flags.askedAlly = true;
          this.offer(n, 'ask', `"늑대왕의 굴을 칠 거다. 혼자선 벅차. 같이 가겠나?"`, [
            { k: 'yes', label: '🐺 함께 간다', desc: '굴로 향한다 · 나도 가야 한다', c: '#ffa040' },
            { k: 'no', label: '거절한다', desc: '혼자 가거나 다른 이를 찾는다', c: '#aab3c6' },
          ]);
        }
        const ally = this.npcs.find((o) => o.id === n.allyId && o.alive && !o.joined && !o.left);
        if (!ally) {
          const cand = this.live().filter((o) => o !== n && !o.gang && !o.hostile && o.trait.brave > 0.45 && (o.rel[n.id] || 0) > 10 && !o.allyOf);
          if (cand.length && !n.flags.recruitT) { n.act = { type: 'askAlly', o: cand[0] }; return; }
        }
        const ready = n.flags.playerAlly || ally || (s.day >= 2 && s.t > 30) || s.day >= 3;
        if (ready) {
          if (!n.flags.wentDen) { n.flags.wentDen = true; this.sit('hunt', n, `${n.name}가 늑대왕의 굴로 향한다${ally ? ` (${ally.name}와 함께)` : n.flags.playerAlly ? ' — 나를 기다린다' : ' — 혼자서'}`, { alarm: true }); }
          n.act = { type: 'goDen' };
          return;
        }
        n.act = this.nearestOf(this.deer, n, 25) ? { type: 'hunt', d: this.nearestOf(this.deer, n, 25) } : { type: 'wander' };
        return;
      }
      case 'wealth': {
        if (n.inv.gold >= p.goldGoal) {
          if (!n.flags.goalDone) this.goalDone(n, '"금화 열두 닢! 이걸로 새 삶을 산다. 길이 열리는 날 떠나겠어."');
          // 떠나는 길은 2일째 낮부터
          if (s.day < 2) { n.act = { type: 'tend', x: n.home.x, z: n.home.z }; n.thought = '금화를 지키며 떠날 날을 기다린다'; return; }
          n.act = { type: 'leave' };
          return;
        }
        const ch = this.nearestOf(this.chests.filter((c) => !c.open), n, 120);
        if (ch) { n.act = { type: 'open', c: ch }; return; }
        // 상자가 바닥났다: 장사하거나(사냥해서 판다) 훔친다
        const rich = this.live().filter((o) => o !== n && o.inv.gold > 0 && o.gang !== n.id).sort((a, b) => b.inv.gold - a.inv.gold)[0];
        if (rich && n.trait.greed > 0.6 && !n.flags.stoleT) { n.act = { type: 'steal', o: rich, what: 'gold' }; return; }
        if (s.gold > 0 && !n.flags.tradeAsked && n.met && !n.offer) {
          n.flags.tradeAsked = true;
          this.offer(n, 'trade', `"금화 한 닢이면 🍖2를 주지. 어때?"`, [
            { k: 'buy', label: '🪙1 → 🍖2', desc: '거래한다', c: '#7ad0c0', need: 'gold' },
            { k: 'no', label: '거절한다', desc: '', c: '#aab3c6' },
          ]);
        }
        const hungry = this.live().find((o) => o !== n && o.needs.hunger > p.eatAt && o.inv.gold > 0 && o.inv.food === 0);
        if (hungry && n.inv.food > 0) { n.act = { type: 'sell', o: hungry }; return; }
        const deer = this.nearestOf(this.deer, n, 30);
        n.act = deer ? { type: 'hunt', d: deer } : { type: 'wander' };
        return;
      }
      case 'heal': {
        const hurt = this.live().filter((o) => o !== n && !o.down && o.hp < o.maxHp * 0.6).sort((a, b) => dist(a, n) - dist(b, n))[0];
        const plHurt = s.player.hp < p.playerHp * 0.5 && dist(s.player, n) < 25;
        if (n.inv.herb > 0 && (hurt || plHurt) && this.clock - (n.flags.healT || -99) > 12) { n.flags.healT = this.clock; n.act = { type: 'heal', o: plHurt ? 'player' : hurt }; return; }
        if (n.inv.herb < 3) {
          const h = this.nearestOf(this.herbs.filter((x) => x.ok), n, 80);
          if (h) {
            const danger = this.monsters.some((m) => dist(m, h) < 10 && m.type !== 'alpha');
            if (danger && n.trait.brave < 0.5) {
              if (!n.flags.askedEscort && n.met && !n.offer) {
                n.flags.askedEscort = true;
                this.offer(n, 'ask', `"약초밭에 늑대가 있어요. 쫓아 주시면 약초를 나눠 드릴게요."`, [
                  { k: 'yes', label: '🌿 쫓아 주겠다', desc: '늑대를 쫓으면 약초 1을 받는다', c: '#6fe08a' },
                  { k: 'no', label: '거절한다', desc: '', c: '#aab3c6' },
                ]);
              }
              n.act = { type: 'wait', x: h.x + (n.x - h.x) * 0.5, z: h.z + (n.z - h.z) * 0.5 };
              return;
            }
            n.act = { type: 'gather', h };
            return;
          }
        }
        n.act = { type: 'tend', x: n.home.x * 0.6, z: n.home.z * 0.6 };
        if (n.flags.healed >= 2) this.goalDone(n, '"두 사람을 살렸어요. 이 땅에도 돌봄이 있다는 걸 보여 줬죠."');
        return;
      }
      case 'home': {
        if (n.inv.food >= p.homeFood) {
          if (!n.flags.goalDone) this.goalDone(n, '"식량이 다 모였어. 길이 열리면 고향으로 간다."');
          if (s.day < 2) { n.act = { type: 'tend', x: n.home.x, z: n.home.z }; return; }
          if (n.rel.player >= 25 && !n.flags.farewell) { n.act = { type: 'farewell' }; return; }
          n.act = { type: 'leave' };
          return;
        }
        const deer = n.trait.brave > 0.4 ? this.nearestOf(this.deer, n, 30) : null;
        if (deer) { n.act = { type: 'hunt', d: deer, keep: true }; return; }
        const bush = this.nearestOf(this.bushes.filter((b) => b.n > 0), n, 70);
        n.act = bush ? { type: 'forage', b: bush, keep: true } : { type: 'wander' };
        return;
      }
      case 'gang': {
        const members = this.live().filter((o) => o.gang === n.id && o !== n);
        n.gang = n.id;
        const raidTime = (s.day >= 2 && s.t > 40 && members.length >= 1) || (s.day >= 3 && s.t > 20);
        if (raidTime && n.flags.raidDay !== s.day) {
          n.flags.raidDay = s.day;
          const hut = this.huts[0];
          const target = hut ? { x: hut.x, z: hut.z, hut } : { x: 0, z: 0 };
          this.sit('raid', n, `🔥 ${n.name}의 무리${members.length ? `(${members.length + 1}명)` : ''}가 ${hut ? `${this.npcs.find((o) => o.id === hut.owner)?.name}의 오두막을` : '화로를'}털러 온다!`, { alarm: true });
          for (const o of [n, ...members]) o.act = { type: 'raid', tgt: target };
          this.say(n, 'raid', {}, 3);
          return;
        }
        if (n.act.type === 'raid') return;
        if (members.length < 2 && (!n.flags.recruitT || this.clock - n.flags.recruitT > 20)) {
          const cand = this.live().filter((o) => o !== n && !o.gang && !o.hostile && !o.down && o.goal !== 'gang' && !(o.flags.refused || []).includes(n.id))
            .map((o) => ({ o, sc: o.trait.greed + o.trait.pride - o.trait.kind + o.needs.hunger / 100 + (o.rel[n.id] || 0) / 100 - Math.max(0, o.rel.player) / 80 }))
            .sort((a, b) => b.sc - a.sc)[0];
          if (cand) { n.act = { type: 'recruit', o: cand.o }; return; }
        }
        // 그 사이에는 빼앗을 것을 찾는다
        const mark = this.live().find((o) => o !== n && o.gang !== n.id && (o.inv.gold > 1 || o.inv.food > 1) && dist(o, n) < 25);
        if (mark && !n.flags.stoleT) { n.act = { type: 'steal', o: mark, what: mark.inv.gold > 1 ? 'gold' : 'food' }; return; }
        n.act = { type: 'wander' };
        return;
      }
      default: n.act = { type: 'wander' };
    }
  }

  moveTo(n, x, z, reach, k = 1, dt) {
    const dx = x - n.x;
    const dz = z - n.z;
    const d = Math.hypot(dx, dz);
    if (d <= reach + 0.05) { n.walk = false; return true; }
    const st = Math.min(d - reach, this.p.npcSpeed * k * dt);
    n.x = clampMap(n.x + (dx / d) * st, this.p.mapHalf - 1);
    n.z = clampMap(n.z + (dz / d) * st, this.p.mapHalf - 1);
    n.face = Math.atan2(dx, dz);
    n.walk = true;
    return false;
  }

  // 고른 행동을 한다
  doAct(n, dt) {
    const a = n.act;
    a.t0 ??= this.clock;
    const p = this.p;
    const s = this.s;
    const G = GOALS[n.goal];
    switch (a.type) {
      case 'fight': {
        const m = a.m;
        if (!this.monsters.includes(m)) { n.act = { type: 'wander' }; break; }
        this.setIcon(n, '⚔');
        n.thought = `${m.def.name}와 싸운다 ❤${Math.round(n.hp)}`;
        if (this.moveTo(n, m.x, m.z, m.def.r + 0.9, 1.1, dt) && n.cd <= 0) {
          n.cd = p.npcCd;
          n.atkT = 0;
          n.face = Math.atan2(m.x - n.x, m.z - n.z);
          this.fx.hit(m.x, m.z, m.def.color);
          this.hurtMonster(m, n.weapon ? p.spearDmg : p.npcDmg, false);
        }
        break;
      }
      case 'flee': {
        const m = a.m;
        this.setIcon(n, '😱');
        n.thought = '도망친다!';
        const toLight = n.rel.player >= 0;
        const ang = Math.atan2(n.z - m.z, n.x - m.x);
        const tx = toLight ? 0 : n.x + Math.cos(ang) * 8;
        const tz = toLight ? 0 : n.z + Math.sin(ang) * 8;
        this.moveTo(n, tx, tz, toLight ? p.lightR - 2 : 0.5, p.fleeSpeed, dt);
        break;
      }
      case 'eat': {
        this.setIcon(n, '🍖');
        n.thought = '먹는다';
        n.walk = false;
        a.t += dt;
        if (a.t > 1.5) { n.inv.food--; n.needs.hunger = Math.max(0, n.needs.hunger - p.foodBite); n.flags.begged = false; n.act = { type: 'wander' }; }
        break;
      }
      case 'forage': {
        const b = a.b;
        this.setIcon(n, '🫐');
        n.thought = n.goal === 'home' ? `식량 ${n.inv.food}/${p.homeFood} · 열매를 딴다` : '배고프다… 열매를 찾자';
        if (b.n <= 0) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, b.x, b.z, 1.2, 1, dt)) {
          a.t = (a.t || 0) + dt;
          if (a.t > 1.2) { a.t = 0; b.n--; b.berries.forEach((be, k) => { be.visible = k < b.n; }); n.inv.food++; this.fx.emit(5, { x: b.x, z: b.z, y: 0.8, color: 0xd8343e, speed: 2, up: 2, life: 0.4, size: 0.25 }); n.act = { type: 'wander' }; }
        }
        break;
      }
      case 'hunt': {
        const d = a.d;
        this.setIcon(n, '🏹');
        n.thought = n.goal === 'home' ? `식량 ${n.inv.food}/${p.homeFood} · 사슴을 쫓는다` : '사슴을 쫓는다';
        if (!this.deer.includes(d)) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, d.x, d.z, 1.3, 1.2, dt) && n.cd <= 0) {
          n.cd = p.npcCd;
          n.atkT = 0;
          this.hurtDeer(d, n.weapon ? p.spearDmg : p.npcDmg + 2, n);
        }
        break;
      }
      case 'chop': {
        const t = a.tr;
        this.setIcon(n, '🪓');
        n.thought = n.goal === 'settle' ? `나무 ${n.inv.wood}/${p.hutWood} · 오두막` : `나무 ${n.inv.wood}/${p.spearWood} · 창을 만든다`;
        if (this.moveTo(n, t.x, t.z, 1.6, 1, dt)) {
          a.t += dt;
          if (a.t > p.chopEvery) {
            a.t = 0; n.inv.wood++; t.wob = 0.25; this.fx.chop(t.x, t.z); if (dist(n, s.player) < 18) sfx.chop();
            if (n.inv.wood >= (n.goal === 'settle' ? p.hutWood : p.spearWood)) n.act = { type: 'wander' };
          }
        }
        break;
      }
      case 'build': {
        this.setIcon(n, '🔨');
        n.thought = `오두막을 짓는다 ${Math.round((a.t / p.buildTime) * 100)}%`;
        if (this.moveTo(n, n.site.x, n.site.z, 1.2, 1, dt)) {
          a.t += dt;
          if (Math.random() < dt * 3) { this.fx.chop(n.site.x, n.site.z); if (dist(n, s.player) < 18) sfx.chop(); }
          if (a.t > p.buildTime) {
            n.inv.wood -= p.hutWood;
            this.buildHut(n.id, n.site.x, n.site.z);
            this.sit('hut', n, `🏠 ${n.name}가 화로 곁에 오두막을 세웠다`);
            this.goalDone(n, '"드디어 내 집이다. 밤이 와도 이젠 여기서 버틴다."');
            n.act = { type: 'tend', x: n.site.x, z: n.site.z };
          }
        }
        break;
      }
      case 'craft': {
        this.setIcon(n, '🛠');
        n.thought = '창을 깎는다';
        n.walk = false;
        a.t += dt;
        if (a.t > p.craftTime) { n.inv.wood -= p.spearWood; n.weapon = 1; this.fx.ring(n.x, n.z, 0xffa040, 2, 0.4); n.act = { type: 'wander' }; }
        break;
      }
      case 'askAlly': {
        const o = a.o;
        this.setIcon(n, '🗣');
        n.thought = `${o.name}에게 함께 가자고 한다`;
        if (!o.alive || o.left || o.joined) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, o.x, o.z, 1.8, 1, dt)) {
          n.flags.recruitT = this.clock;
          this.say(n, 'allyAsk', {}, 2.2);
          const yes = o.trait.brave * 0.6 + (o.rel[n.id] || 0) / 100 + 0.2 > 0.65;
          o.pendingSay = { key: yes ? 'allyYes' : 'allyNo', t: 0.9 };
          if (yes) { n.allyId = o.id; o.allyOf = n.id; this.sit('chat', n, `${o.name}가 ${n.name}의 늑대왕 사냥에 함께하기로 했다`); } else { this.relTo(n, o.id, -5); }
          n.act = { type: 'wander' };
        }
        break;
      }
      case 'goDen': {
        this.setIcon(n, '🐺');
        const ally = this.npcs.find((o) => o.id === n.allyId && o.alive);
        n.thought = `늑대왕을 치러 간다${ally ? ` · ${ally.name}와` : ''}`;
        // 나와 함께 가기로 했다면 굴 앞에서 기다린다
        if (n.flags.playerAlly && !n.flags.denStarted) {
          if (dist(s.player, this.den) < 15) { n.flags.denStarted = true; this.ui.toast(`${n.name}: "왔군. 가자!"`, 2); } else {
            const ang = Math.atan2(-this.den.z, -this.den.x);
            this.moveTo(n, this.den.x + Math.cos(ang) * 13, this.den.z + Math.sin(ang) * 13, 0.6, 1, dt);
            n.thought = '굴 앞에서 나를 기다린다';
            break;
          }
        }
        if (this.alpha && !this.alpha.dead) {
          if (this.moveTo(n, this.alpha.x, this.alpha.z, 1.6, 1, dt) && n.cd <= 0) {
            n.cd = p.npcCd;
            n.atkT = 0;
            this.hurtMonster(this.alpha, n.weapon ? p.spearDmg : p.npcDmg, false);
          }
        }
        break;
      }
      case 'open': {
        const c = a.c;
        this.setIcon(n, '🪙');
        n.thought = `금화 ${n.inv.gold}/${p.goldGoal} · 상자를 찾는다`;
        if (c.open) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, c.x, c.z, 1.1, 1, dt)) this.openChest(c, n);
        break;
      }
      case 'gather': {
        const h = a.h;
        this.setIcon(n, '🌿');
        n.thought = `약초 ${n.inv.herb} · 약초를 캔다`;
        if (!h.ok) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, h.x, h.z, 1.0, 1, dt)) {
          h.ok = false; h.t = 0; h.mesh.visible = false; n.inv.herb++; this.fx.purify(h.x, h.z);
          if (n.flags.escort && dist(n, s.player) < 20) { n.flags.escort = false; s.herb++; this.relTo(n, 'player', 12); this.sit('gift', n, `${n.name}: "덕분에 약초를 캤어요. 하나 드릴게요." (🌿+1)`, { direct: true }); this.ui.render(); }
          n.act = { type: 'wander' };
        }
        break;
      }
      case 'heal': {
        const o = a.o === 'player' ? s.player : a.o;
        this.setIcon(n, '💚');
        n.thought = `${a.o === 'player' ? '나' : a.o.name}를 치료하러 간다`;
        if (a.o !== 'player' && (!a.o.alive || a.o.joined)) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, o.x, o.z, 1.6, 1.15, dt)) {
          n.inv.herb--;
          n.flags.healed = (n.flags.healed || 0) + 1;
          this.fx.purify(o.x, o.z);
          sfx.purify();
          if (a.o === 'player') {
            s.player.hp = Math.min(p.playerHp, s.player.hp + p.healAmount);
            this.sit('healed', n, `${n.name}가 나를 치료해 주었다 (❤+${p.healAmount})`, { direct: true });
            this.say(n, 'hurtAlly');
            this.relTo(n, 'player', 5);
          } else {
            a.o.hp = Math.min(a.o.maxHp, a.o.hp + p.healAmount);
            this.say(n, 'hurtAlly');
            this.relTo(a.o, n.id, 25);
            this.sit('healed', n, `${n.name}가 다친 ${a.o.name}를 치료했다`);
          }
          n.act = { type: 'wander' };
        }
        break;
      }
      case 'revive': {
        const o = a.o;
        this.setIcon(n, '🤲');
        n.thought = `쓰러진 ${o.name}에게 달려간다`;
        if (!o.down || !o.alive) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, o.x, o.z, 1.3, 1.25, dt)) {
          a.t = (a.t || 0) + dt;
          if (a.t > 2.5) { if (n.inv.herb > 0) n.inv.herb--; this.reviveNpc(o, n); n.act = { type: 'wander' }; }
        }
        break;
      }
      case 'chat': {
        const o = a.o;
        if (!o.alive || o.left || o.joined || o.down) { n.act = { type: 'wander' }; break; }
        this.setIcon(n, '💬');
        n.thought = `${o.name}와 이야기한다`;
        if (this.moveTo(n, o.x, o.z, 1.6, 1, dt)) {
          if (o.act.type !== 'chat' || o.act.o !== n) o.act = { type: 'chat', o: n, t: 0, passive: true };
          if (!a.passive) {
            if (!a.s0) { a.s0 = true; this.say(n, 'hello', { o: o.name }, 1.5); }
            if (a.t > 1.1 && !a.s1) {
              a.s1 = true;
              const r = n.rel.player || 0;
              const topic = Math.abs(r) > 25 ? (r > 0 ? 'topic.playerGood' : 'topic.playerBad') : pick(Math.random, ['topic.goal', 'topic.goal', 'topic.night', 'topic.food']);
              const g = GOALS[n.goal].text.replace(/다$/, '는 중이야').replace(/는는/, '는');
              this.say(n, topic, { g }, 1.8);
            }
            if (a.t > 2.3 && !a.s2) {
              a.s2 = true;
              const clash = n.trait.pride * o.trait.pride > 0.5 || (o.rel[n.id] || 0) < -20;
              this.say(o, clash ? 'clash' : 'agree', {}, 1.8);
            }
          }
          a.t += dt;
          if (a.t > p.chatTime && !a.passive) this.finishChat(n, o);
        }
        break;
      }
      case 'steal': {
        const o = a.o;
        this.setIcon(n, '🫳');
        n.thought = `${o.name}의 ${a.what === 'gold' ? '금화' : '먹을 것'}를 노린다`;
        if (!o.alive || o.left || o.joined || (a.what === 'gold' ? o.inv.gold : o.inv.food) <= 0) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, o.x, o.z, 1.3, 1.15, dt)) this.doSteal(n, o, a.what);
        break;
      }
      case 'buy':
      case 'sell': {
        const o = a.o;
        this.setIcon(n, '🤝');
        n.thought = a.type === 'buy' ? `${o.name}에게 먹을 것을 산다` : `${o.name}에게 먹을 것을 판다`;
        if (!o.alive || o.left || o.joined) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, o.x, o.z, 1.6, 1, dt)) {
          const buyer = a.type === 'buy' ? n : o;
          const seller = a.type === 'buy' ? o : n;
          if (buyer.inv.gold > 0 && seller.inv.food > 0) {
            buyer.inv.gold--; seller.inv.gold++; seller.inv.food--; buyer.inv.food++;
            this.relTo(buyer, seller.id, 8); this.relTo(seller, buyer.id, 8);
            this.sit('trade', seller, `${seller.name}가 ${buyer.name}에게 🍖을 금화 한 닢에 팔았다`);
            this.say(seller, 'trade');
          }
          n.act = { type: 'wander' };
        }
        break;
      }
      case 'recruit': {
        const o = a.o;
        this.setIcon(n, '🗡');
        n.thought = `${o.name}를 무리로 꾄다`;
        if (!o.alive || o.left || o.joined || o.gang) { n.act = { type: 'wander' }; break; }
        if (this.moveTo(n, o.x, o.z, 1.8, 1, dt)) {
          n.flags.recruitT = this.clock;
          this.say(n, 'recruitAsk', {}, 2.4);
          const chance = 0.2 + o.trait.greed * 0.45 + (o.needs.hunger > p.eatAt ? 0.3 : 0) + ((o.rel[n.id] || 0) > 0 ? 0.15 : 0) - o.trait.kind * 0.45 - (o.rel.player > 30 ? 0.35 : 0) + (o.rel.player < -30 ? 0.25 : 0);
          if (Math.random() < chance) {
            o.gang = n.id;
            if (n.inv.food > 0 && o.needs.hunger > p.eatAt) { n.inv.food--; o.inv.food++; }
            this.sit('recruit', n, `🗡 ${o.name}가 ${n.name}의 무리에 들어갔다`);
            o.pendingSay = { key: 'recruitYes', t: 0.9 };
          } else {
            o.flags.refused = [...(o.flags.refused || []), n.id];
            o.pendingSay = { key: 'recruitNo', t: 0.9 };
            this.relTo(o, n.id, -25);
            this.relTo(n, o.id, -15);
            this.sit('quarrel', n, `${o.name}: "누가 너 같은 놈 밑에 들어가?" — ${n.name}의 꾐을 뿌리쳤다`);
            if (n.trait.pride > 0.7 && Math.random() < 0.5) { n.act = { type: 'brawl', o, t: 0 }; o.act = { type: 'brawl', o: n, t: 0 }; this.sit('brawl', n, `🥊 ${n.name}와 ${o.name}가 주먹다짐을 벌인다!`); break; }
          }
          n.act = { type: 'wander' };
        }
        break;
      }
      case 'brawl': {
        const o = a.o;
        this.setIcon(n, '🥊');
        n.thought = `${o.name}와 싸운다 ❤${Math.round(n.hp)}`;
        if (!o.alive || o.down || o.joined || o.left) { n.act = { type: 'wander' }; break; }
        a.t += dt;
        if (this.moveTo(n, o.x, o.z, 1.2, 1.1, dt) && n.cd <= 0) {
          n.cd = p.npcCd * 1.2;
          n.atkT = 0;
          o.hp -= 7;
          o.hitT = 0;
          this.fx.hit(o.x, o.z, 0xffb070);
          if (dist(n, s.player) < 18) sfx.hit(false);
          if (o.hp < o.maxHp * 0.4 || a.t > 12) {
            // 진 쪽이 물러난다
            this.relTo(o, n.id, -30);
            n.act = { type: 'wander' };
            o.act = { type: 'goHome' };
            this.sit('brawl', n, `${o.name}가 ${n.name}에게 맞고 물러났다`);
          }
        }
        break;
      }
      case 'follow': {
        const o = a.o;
        this.setIcon(n, o.goal === 'gang' ? '🗡' : '👣');
        n.thought = `${o.name}를 따른다`;
        if (!o.alive || o.left || o.joined) { n.act = { type: 'wander' }; break; }
        if (o.act.type === 'raid' && n.act.type !== 'raid') { n.act = { ...o.act }; break; }
        this.moveTo(n, o.x + Math.cos(n.x) * 1.5, o.z + Math.sin(n.z) * 1.5, 1.6, 1.05, dt);
        break;
      }
      case 'raid': {
        this.setIcon(n, '🔥');
        n.thought = '약탈하러 간다';
        const t = a.tgt;
        if (this.moveTo(n, t.x, t.z, t.hut ? 2 : p.lightR + 1, 1.05, dt)) {
          if (t.hut && t.hut.wood > 0) { t.hut.wood = 0; n.inv.wood += 4; const ow = this.npcs.find((o) => o.id === t.hut.owner); if (ow) this.relTo(ow, n.id, -60); this.sit('theft', n, `${n.name}의 무리가 오두막의 나무를 털어 갔다`); }
          // 화로에 닿으면 나와 싸운다
          this.makeBandit(n, '약탈');
        }
        if (dist(n, s.player) < 7) this.makeBandit(n, '약탈');
        break;
      }
      case 'shelter': {
        this.setIcon(n, '🏕');
        n.thought = '화로 곁에서 밤을 난다';
        const foe = this.nearestFoe(n, p.lightR + 4);
        if (foe && this.inLight(foe.x, foe.z) && n.trait.brave >= 0.3) { n.act = { type: 'fight', m: foe }; break; }
        const ang = (parseInt(n.id.slice(1), 10) / 7) * Math.PI * 2;
        this.moveTo(n, Math.cos(ang) * 3.5, Math.sin(ang) * 3.5, 0.5, 1.2, dt);
        break;
      }
      case 'rest': {
        this.setIcon(n, '💤');
        n.thought = '야영지에서 밤을 난다';
        this.moveTo(n, a.x, a.z, 0.6, 1.1, dt);
        break;
      }
      case 'goHome': {
        this.setIcon(n, '🏕');
        n.thought = '야영지로 돌아간다';
        if (this.moveTo(n, n.home.x, n.home.z, 1, 1, dt)) n.act = { type: 'wander' };
        break;
      }
      case 'tend': {
        this.setIcon(n, G.icon);
        n.thought = n.flags.goalDone ? '목표를 이루고 쉰다' : G.text;
        if (!a.tx || this.moveTo(n, a.tx, a.tz, 0.5, 0.5, dt)) { a.tx = a.x + (Math.random() - 0.5) * 5; a.tz = a.z + (Math.random() - 0.5) * 5; }
        break;
      }
      case 'wait': {
        this.setIcon(n, a.icon || '😟');
        n.thought = a.text || '약초밭의 늑대가 무섭다';
        this.moveTo(n, a.x, a.z, 0.5, 1, dt);
        break;
      }
      case 'leave': {
        this.setIcon(n, '🧭');
        n.thought = '이 땅을 떠난다';
        const ang = Math.atan2(n.z, n.x);
        const tx = Math.cos(ang) * (p.mapHalf + 3);
        const tz = Math.sin(ang) * (p.mapHalf + 3);
        n.x += Math.cos(ang) * p.npcSpeed * dt;
        n.z += Math.sin(ang) * p.npcSpeed * dt;
        n.face = Math.atan2(Math.cos(ang), Math.sin(ang));
        n.walk = true;
        if (Math.max(Math.abs(n.x), Math.abs(n.z)) > p.mapHalf - 0.5 || Math.hypot(tx - n.x, tz - n.z) < 1) {
          n.left = true;
          n.mesh.visible = false;
          this.sit('leave', n, `🧭 ${n.name}(${n.job.name})가 이 땅을 떠났다`, { alarm: dist(n, s.player) < 40 });
          this.ui.render();
        }
        break;
      }
      case 'farewell': {
        this.setIcon(n, '🎁');
        n.thought = '떠나기 전에 인사하러 간다';
        if (this.moveTo(n, s.player.x, s.player.z, 2, 1.1, dt)) {
          n.flags.farewell = true;
          n.inv.food--;
          s.food++;
          s.herb++;
          this.sit('gift', n, `🎁 ${n.name}: "고마웠어. 이거 받아. (🍖+1 🌿+1)" — 고향으로 떠난다`, { direct: true });
          this.offer(n, 'leave', '"…같이 가자고 하면, 남을 수도 있어."', [
            { k: 'join', label: '◆ 남아 달라고 한다', desc: '고향 대신 동료가 된다', c: BRANCH[n.branch].css },
            { k: 'no', label: '보내 준다', desc: '고향으로 떠난다', c: '#aab3c6' },
          ]);
          n.act = { type: 'wander' };
        }
        break;
      }
      case 'down': break;
      default: {
        // wander: 집 둘레를 거닌다
        this.setIcon(n, G.icon);
        n.thought = G.text;
        if (!a.tx || this.moveTo(n, a.tx, a.tz, 0.5, 0.55, dt)) {
          a.tx = clampMap(n.home.x + (Math.random() - 0.5) * 16, p.mapHalf - 3);
          a.tz = clampMap(n.home.z + (Math.random() - 0.5) * 16, p.mapHalf - 3);
        }
      }
    }
  }

  finishChat(n, o) {
    const p = this.p;
    n.needs.social = 0;
    o.needs.social = Math.max(0, o.needs.social - 60);
    // 성격이 맞으면 가까워지고, 자존심끼리는 부딪힌다
    let dv = 6 + (n.trait.kind + o.trait.kind) * 8 - (n.trait.pride * o.trait.pride) * 22 + (Math.random() - 0.5) * 14;
    if (o.flags.grief) dv += 5;
    this.relTo(n, o.id, dv);
    this.relTo(o, n.id, dv);
    // 나에 대한 소문이 퍼진다
    for (const [a, b] of [[n, o], [o, n]]) {
      const r = a.rel.player || 0;
      if (Math.abs(r) > 25 && (b.rel[a.id] || 0) > -10) {
        const before = b.rel.player || 0;
        this.relTo(b, 'player', r * 0.25);
        if (Math.abs((b.rel.player || 0) - before) >= 5) this.sit('gossip', a, `${a.name}가 ${b.name}에게 내 이야기를 했다 — ${r > 0 ? '좋은' : '나쁜'} 소문`, {});
      }
    }
    if ((n.rel[o.id] || 0) < -30 && (n.trait.pride > 0.6 || o.trait.pride > 0.6)) {
      this.sit('quarrel', n, `💢 ${n.name}와 ${o.name}가 말다툼을 벌였다`);
      if (Math.random() < 0.5) { n.act = { type: 'brawl', o, t: 0 }; o.act = { type: 'brawl', o: n, t: 0 }; this.sit('brawl', n, `🥊 ${n.name}와 ${o.name}가 주먹다짐을 벌인다!`); return; }
    } else if (dv > 12) this.sit('chat', n, `${n.name}와 ${o.name}가 즐겁게 이야기를 나눴다`);
    n.act = { type: 'wander' };
    o.act = { type: 'wander' };
  }

  doSteal(n, o, what) {
    const k = what === 'gold' ? 'gold' : 'food';
    const take = Math.min(o.inv[k], what === 'gold' ? 2 : 1);
    o.inv[k] -= take;
    n.inv[k] += take;
    n.flags.stoleT = this.clock;
    this.relTo(o, n.id, -50);
    this.sit('theft', n, `🫳 ${n.name}가 ${o.name}의 ${what === 'gold' ? `금화 ${take}닢` : '먹을 것'}을 훔쳤다`);
    this.say(n, 'thief');
    this.say(o, 'victim', {}, 2.6);
    n.flags.stoleFrom = { who: o.id, what: k, n: take, t: this.clock };
    if (o.trait.brave > 0.6 && !o.down) { o.act = { type: 'brawl', o: n, t: 0 }; n.act = { type: 'brawl', o, t: 0 }; this.sit('brawl', o, `🥊 ${o.name}가 도둑 ${n.name}에게 덤벼든다!`); return; }
    n.act = { type: 'wander' };
  }

  openChest(c, by) {
    c.open = true;
    c.lid.rotation.x = -1.9;
    this.fx.emit(12, { x: c.x, z: c.z, y: 0.7, color: 0xffd24a, speed: 3, up: 4, life: 0.6, size: 0.3 });
    if (by === 'player') {
      this.s.gold += c.gold;
      sfx.gem('guard');
      this.ui.float(c.x, 1.8, c.z, `🪙+${c.gold}`, '#ffd24a');
      // 재물을 쫓는 사람이 노리던 상자를 내가 열었다
      const w = this.live().find((n) => n.act.type === 'open' && n.act.c === c);
      if (w) { this.relTo(w, 'player', -12); this.sit('grudge', w, `${w.name}: "내가 먼저 찾은 상자였는데!"`); }
      this.ui.render();
    } else {
      by.inv.gold += c.gold;
      if (dist(by, this.s.player) < 18) sfx.gem('guard');
    }
  }

  buildHut(owner, x, z, quiet = false) {
    const g = new THREE.Group();
    const wallM = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 1, flatShading: true });
    const roofM = new THREE.MeshStandardMaterial({ color: 0x5a3a2a, roughness: 1, flatShading: true });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 2), wallM);
    wall.position.y = 0.7;
    wall.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.8, 1.2, 4), roofM);
    roof.position.y = 2;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.05), new THREE.MeshBasicMaterial({ color: 0x2a1a10 }));
    door.position.set(0, 0.45, 1.01);
    g.add(wall, roof, door);
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(-x, -z);
    this.scene.add(g);
    const h = { owner, x, z, wood: 4, mesh: g };
    this.huts.push(h);
    if (!quiet) { this.fx.dust(x, z); this.fx.ring(x, z, 0xd9a441, 4, 0.6); sfx.fence(); }
    return h;
  }

  expireOffer(n) {
    const o = n.offer;
    n.offer = null;
    if (o.kind === 'shelter') { n.shelter = false; }
    if (o.kind === 'leave') { /* 대답이 없으면 떠난다 */ }
    this.ui.render();
  }

  // ───────── 내 행동 ─────────
  nearest() {
    const pl = this.s.player;
    const c = [];
    for (const n of this.live()) if (!n.hostile) c.push({ kind: n.down ? 'downNpc' : 'npc', o: n, d: dist(n, pl), r: this.p.talkR });
    for (const b of this.bushes) if (b.n > 0) c.push({ kind: 'bush', o: b, d: dist(b, pl), r: 1.8 });
    for (const h of this.herbs) if (h.ok) c.push({ kind: 'herb', o: h, d: dist(h, pl), r: 1.6 });
    for (const ch of this.chests) if (!ch.open) c.push({ kind: 'chest', o: ch, d: dist(ch, pl), r: 1.8 });
    for (const sh of this.shadows) c.push({ kind: 'shadow', o: sh, d: dist(sh, pl), r: 1.9 });
    for (const t of this.trees) c.push({ kind: 'tree', o: t, d: dist(t, pl), r: 2.2 });
    const order = { npc: 0, downNpc: 0, chest: 1, herb: 1, bush: 1, shadow: 2, tree: 3 };
    return c.filter((x) => x.d <= x.r).sort((a, b) => order[a.kind] - order[b.kind] || a.d - b.d)[0] || null;
  }

  interact() {
    const n = this.nearest();
    if (!n) return;
    const s = this.s;
    if (n.kind === 'npc') { this.talk(n.o); return; }
    if (n.kind === 'downNpc') {
      const o = n.o;
      if (s.herb > 0) { s.herb--; this.reviveNpc(o, 'player'); this.ui.render(); return; }
      if (this.player.chopCd > 0) return;
      this.player.chopCd = 0.35;
      o.flags.lift = (o.flags.lift || 0) + 1;
      this.ui.float(o.x, 2, o.z, `${o.flags.lift}/3`, '#6fe08a');
      sfx.chop();
      if (o.flags.lift >= 3) { o.flags.lift = 0; this.reviveNpc(o, 'player'); }
      return;
    }
    if (n.kind === 'bush') {
      const b = n.o;
      b.n--;
      b.berries.forEach((be, k) => { be.visible = k < b.n; });
      s.food++;
      sfx.wood();
      this.ui.float(b.x, 1.6, b.z, '🍖+1', '#ffd27a');
      // 굶주린 이가 노리던 덤불
      const w = this.live().find((o) => o.act.type === 'forage' && o.act.b === b && o.needs.hunger > this.p.starveAt);
      if (w && b.n === 0) { this.relTo(w, 'player', -8); this.sit('grudge', w, `${w.name}: "마지막 열매였는데…"`); }
      this.ui.render();
      return;
    }
    if (n.kind === 'herb') { const h = n.o; h.ok = false; h.t = 0; h.mesh.visible = false; s.herb++; this.fx.purify(h.x, h.z); sfx.purify(); this.ui.float(h.x, 1.4, h.z, '🌿+1', '#b59cf0'); this.ui.render(); return; }
    if (n.kind === 'chest') { this.openChest(n.o, 'player'); return; }
    super.interact();
  }

  onKeyExtra(k) {
    if (k === 'q') {
      const s = this.s;
      if (s.food <= 0) { sfx.deny(); this.ui.toast('🍖 먹을 것이 없다', 1.2); return true; }
      if (s.player.hp >= this.p.playerHp) { this.ui.toast('지금은 배부르다', 1); return true; }
      s.food--;
      s.player.hp = Math.min(this.p.playerHp, s.player.hp + this.p.eatHeal);
      sfx.wood();
      this.ui.float(s.player.x, 2, s.player.z, `❤+${this.p.eatHeal}`, '#ff8a8a');
      this.ui.render();
      return true;
    }
    return false;
  }

  // 말 걸기: 목표·성격·관계에 따라 고를 것이 달라진다
  talk(n) {
    const s = this.s;
    const p = this.p;
    if (!n.known) { n.known = true; this.relTo(n, 'player', 3); this.how(n, 'talk', HOW.talk, '알게 됨'); }
    if (!n.met) this.meet(n);
    const L = LINES[n.persona];
    const opts = [];
    const h = {};
    const close = () => this.ui.render();
    // 부탁이 있으면 맨 위에
    if (n.offer) {
      const of = n.offer;
      for (const o of of.opts) {
        const lack = (o.need === 'food' && s.food < 1) || (o.need === 'wood3' && s.wood < 3) || (o.need === 'gold' && s.gold < 1);
        opts.push({ k: `of_${o.k}`, label: o.label, desc: lack ? `${o.desc} (모자람)` : o.desc, c: o.c, disabled: lack });
        h[`of_${o.k}`] = () => { n.offer = null; this.answer(n, of.kind, o.k); close(); };
      }
    }
    // 무엇이 필요한지에 맞춰 준다
    const need = n.needs.hunger > p.eatAt ? 'food' : n.goal === 'settle' && !this.huts.some((x) => x.owner === n.id) ? 'wood' : n.goal === 'heal' ? 'herb' : n.goal === 'wealth' ? 'gold' : n.goal === 'revenge' && !n.weapon ? 'wood' : null;
    const give = (k, icon, have) => {
      opts.push({ k: `give_${k}`, label: `${icon} 1 준다`, desc: `${need === k ? '지금 꼭 필요한 것 · 관계가 크게 좋아진다' : '관계가 조금 좋아진다'}${have < 1 ? ' (없음)' : ''}`, c: '#ffd27a', disabled: have < 1 });
      h[`give_${k}`] = () => {
        s[k]--;
        n.inv[k]++;
        this.relTo(n, 'player', need === k ? p.relNeed : p.relGift);
        if (k === 'food' && n.needs.hunger > p.eatAt) n.flags.begged = false;
        this.how(n, need === k ? 'ask' : 'talk', HOW.give, `${icon} 줌`);
        this.ui.toast(`${n.name}: ${L.thanks}`, 2.5);
        this.fx.ring(n.x, n.z, 0xffd27a, 2, 0.4);
        sfx.wood();
        close();
      };
    };
    give('food', '🍖', s.food);
    give('wood', '🪵', s.wood);
    if (n.goal === 'heal' || n.goal === 'wealth' || need === 'herb') give('herb', '🌿', s.herb);
    if (n.goal === 'wealth' || n.goal === 'gang') give('gold', '🪙', s.gold);
    // 도둑질을 봤다면 따진다
    const st = n.flags.stoleFrom;
    if (st && this.clock - st.t < 60) {
      const victim = this.npcs.find((o) => o.id === st.who);
      opts.push({ k: 'confront', label: `⚖ 훔친 것을 돌려주라고 한다`, desc: `${victim?.name}에게 돌려준다${n.trait.pride > 0.6 ? ' · 거만한 이는 칼을 뽑을 수 있다' : ''}`, c: '#e0a040' });
      h.confront = () => {
        n.flags.stoleFrom = null;
        if (n.trait.pride > 0.6 && n.rel.player < 30) { this.how(n, 'theft', HOW.side, '맞섬'); this.makeBandit(n, '따져 묻자 칼을 뽑았다'); close(); return; }
        n.inv[st.what] = Math.max(0, n.inv[st.what] - st.n);
        if (victim) { victim.inv[st.what] += st.n; this.relTo(victim, 'player', 25); }
        this.relTo(n, 'player', -10);
        this.how(n, 'theft', HOW.side, '돌려줌');
        this.sit('theft', n, `${n.name}가 마지못해 ${victim?.name}에게 훔친 것을 돌려줬다`, { direct: true });
        close();
      };
    }
    // 무리
    if (n.gang === n.id) {
      opts.push({ k: 'pay', label: `🪙${p.bribeGold} 주고 손 떼라고 한다`, desc: '무리를 흩어 버린다', c: '#7ad0c0', disabled: s.gold < p.bribeGold });
      h.pay = () => {
        s.gold -= p.bribeGold;
        n.inv.gold += p.bribeGold;
        n.flags.raidDay = 99;
        for (const o of this.live()) if (o.gang === n.id && o !== n) o.gang = null;
        this.relTo(n, 'player', 15);
        this.how(n, 'recruit', HOW.pay, '무리 흩어짐');
        this.sit('trade', n, `${n.name}: "…좋다. 이 땅은 네 몫으로 남겨 두지." 무리를 흩었다`, { direct: true });
        close();
      };
    }
    // 동료로
    const canJoin = n.rel.player >= p.joinRel || (n.flags.goalDone && n.rel.player >= 10) || (n.goal === 'revenge' && n.flags.avenged === 'player');
    opts.push({ k: 'join', label: '◆ 동료로 청한다', desc: canJoin ? `받아들일 것 같다 · ${BRANCH[n.branch].name} 갈래` : `아직 믿지 않는다 (관계 ${Math.round(n.rel.player)}/${n.flags.goalDone ? 10 : p.joinRel})`, c: BRANCH[n.branch].css });
    h.join = () => {
      if (!canJoin) { this.relTo(n, 'player', -2); this.ui.toast(`${n.name}: ${L.no}`, 2.2); sfx.deny(); close(); return; }
      this.joinNpc(n, HOW.join);
    };
    // 빼앗기
    const best = ['gold', 'food', 'herb', 'wood'].find((k) => n.inv[k] > 0);
    if (best) {
      opts.push({ k: 'rob', label: `🗡 ${({ gold: '금화', food: '먹을 것', herb: '약초', wood: '나무' })[best]}를 빼앗는다`, desc: `${n.trait.brave > 0.6 ? '맞서 싸울 것이다' : '겁먹고 내놓는다'} · 소문이 난다`, c: '#ff7a7a' });
      h.rob = () => {
        const take = n.inv[best];
        this.relTo(n, 'player', p.relSteal);
        for (const o of this.live()) if ((o.rel[n.id] || 0) > 20) this.relTo(o, 'player', -15);
        this.how(n, 'theft', HOW.rob, `${best} 빼앗음`);
        if (n.trait.brave > 0.6) { this.makeBandit(n, '빼앗으려 하자 맞섰다'); close(); return; }
        n.inv[best] = 0;
        s[best] += take;
        this.sit('grudge', n, `😠 ${n.name}: ${L.angry} (빼앗김)`, { direct: true });
        n.act = { type: 'goHome' };
        close();
      };
    }
    opts.push({ k: 'bye', label: '그만 간다', desc: '', c: '#aab3c6' });
    h.bye = close;
    const G = GOALS[n.goal];
    const relW = n.rel.player > 30 ? '나를 믿는다' : n.rel.player > 5 ? '호의가 있다' : n.rel.player < -30 ? '나를 미워한다' : n.rel.player < -5 ? '경계한다' : '아직 낯설다';
    const line = n.offer ? n.offer.text : n.flags.grief ? '"…친구를 잃었어. 이 땅은 너무 가혹해."' : n.needs.hunger > p.starveAt ? '"배가… 너무 고파."' : L.hi;
    this.ui.talk29(n, {
      eyebrow: `${n.trait.name} ${n.name} · ${n.job.name}(${BRANCH[n.branch].name})`,
      goal: `${G.icon} ${G.name} — ${G.text}${n.flags.goalDone ? ' ✨ 이룸' : ''}`,
      rel: n.rel.player, relW, line, opts,
    }, h);
  }

  answer(n, kind, k) {
    const s = this.s;
    const p = this.p;
    if (kind === 'starving') {
      if (k === 'give') { s.food--; n.inv.food++; this.relTo(n, 'player', p.relNeed + 8); this.how(n, kind, HOW.give, '먹을 것 줌'); this.ui.toast(`${n.name}: ${LINES[n.persona].thanks}`, 2.5); } else { this.relTo(n, 'player', p.relRefuse); this.how(n, kind, HOW.refuse, '굶주림'); }
    } else if (kind === 'ask' && n.goal === 'settle') {
      if (k === 'give') { s.wood -= 3; n.inv.wood += 3; this.relTo(n, 'player', p.relNeed); this.how(n, kind, HOW.give, '🪵3 줌'); } else { this.relTo(n, 'player', -4); this.how(n, kind, HOW.refuse, '혼자 모음'); }
    } else if (kind === 'ask' && n.goal === 'revenge') {
      if (k === 'yes') { n.flags.playerAlly = true; this.relTo(n, 'player', 12); this.how(n, kind, HOW.fightAlong, '굴로 감'); this.ui.toast(`${n.name}: "좋다. 굴에서 보자." — 굴은 지도에 🐺로 보인다`, 3.5); } else { this.relTo(n, 'player', -6); this.how(n, kind, HOW.refuse, '혼자 감'); }
    } else if (kind === 'ask' && n.goal === 'heal') {
      if (k === 'yes') { n.flags.escort = true; this.relTo(n, 'player', 8); this.how(n, kind, HOW.fightAlong, '약초밭'); n.flags.askedEscort = false; } else { this.relTo(n, 'player', -4); this.how(n, kind, HOW.refuse, '무서워함'); }
    } else if (kind === 'trade') {
      if (k === 'buy') { s.gold--; s.food += 2; n.inv.gold++; this.relTo(n, 'player', 8); this.how(n, kind, HOW.trade, '🪙1→🍖2'); sfx.wood(); } else this.how(n, kind, HOW.refuse, '거래 안 함');
    } else if (kind === 'shelter') {
      if (k === 'yes') { n.shelter = true; this.relTo(n, 'player', 12); this.how(n, kind, HOW.shelter, '화로 곁'); } else { this.relTo(n, 'player', p.relRefuse); this.how(n, kind, HOW.refuse, '야영지로'); }
    } else if (kind === 'leave') {
      if (k === 'join') { n.flags.goalDone = true; this.joinNpc(n, HOW.join); } else this.how(n, kind, HOW.refuse, '보내 줌');
    }
  }

  joinNpc(n, how) {
    const e = { id: n.id, name: n.name, job: n.job, branch: n.branch, x: n.x, z: n.z, injured: n.injured, persona: { name: n.trait.name } };
    this.join(e, () => {
      n.joined = true;
      n.mesh.visible = false;
      n.offer = null;
      this.how(n, 'join', how, '합류');
      this.sit('goal', n, `◆ ${n.name}(${n.job.name})가 동료가 되었다: ${LINES[n.persona].join}`, { direct: true });
      for (const o of this.live()) if ((o.rel[n.id] || 0) < -30) this.relTo(o, 'player', -10);
    }, () => {});
  }

  summary(result) {
    const methods = new Set(this.res.map((r) => r.method).filter((m) => m && m !== HOW.talk));
    return {
      result,
      day: this.s.day,
      kills: this.kills,
      joins: this.joinsTotal,
      buildsEver: [...this.buildsEver],
      restarts: this.restarts,
      minutes: Math.round(this.clock / 6) / 10,
      encounters: this.res,
      situations: this.news.filter((x) => x.near).map((x) => ({ day: x.day, kind: x.kind, text: x.text })),
      npcs: this.npcs.map((n) => ({ name: n.name, goal: n.goal, persona: n.persona, rel: Math.round(n.rel.player), state: !n.alive ? '죽음' : n.joined ? '동료' : n.left ? '떠남' : n.flags.goalDone ? '목표 이룸' : '삶' })),
      metrics: {
        '만난 NPC 수': this.seen.size,
        '만난 상황 종류': this.sitSeen.size,
        '푼 방법 종류': methods.size,
        '구하지 못한 수': this.deaths,
      },
    };
  }

  dispose() {
    super.dispose();
  }
}
