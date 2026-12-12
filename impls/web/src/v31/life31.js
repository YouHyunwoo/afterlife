import * as THREE from 'three';
import { JOBS, rng, pick } from '../v26/content26.js';
import { Life30 } from '../v30/life30.js';
import { TRAITS, LINES, HOW } from '../v29/content29.js';
import { personModel, animate } from '../v30/models30.js';
import {
  P31, MON31, LAIR_CAP, DIURNAL, NOCTURNAL, FOOD, MEATS, ING_ORDER, SKILL, recipeOf, RECIPES, WIDE, NARROW,
  CLUES, CLUE_IDS, WEAK, SURVIVORS, ZONES, zoneOf, WEATHER_BY_DAY31,
} from './content31.js';
import { boarModel, lizardModel, toadModel, bossModel, campfireModel, skewerModel, caveModel, towerModel, hutModel, ruinsModel, eggsModel, softTexture } from './models31.js';
import { wolfModel, deerModel } from '../v30/models30.js';
import { UI31 } from './ui31.js';
import * as sfx from '../v27/sfx27.js';

// P31(gem P07 · 가설 H03@1): 굶주린 전사의 요리.
// P30(살아 있는 땅)의 지형·생태·날씨·빛을 그대로 쓰고, 그 위에 C4의 기획을 모두 얹는다.
//  · 배 칸과 소화(N23): 먹은 마물의 힘이 칸에 담기고 시간이 지나면 약해지다 사라진다. 칸이 차면 비울 칸을 고른다.
//  · 요리(N24): 모닥불·캠프에서 굽는다 · 두 재료를 섞으면 힘이 섞인다 · 날것은 세지만 탈이 난다 · 냄새가 쌓여 바람을 탄다.
//  · 길들이기(N25) · 모닥불과 잠(N26) · 캠프(N27) · 죽음과 강화(N28) · 재료와 재화(N29) · 단서(N30) · 보스와 결말(N31)
//  · 생존자 둘(N02·N03·N11): 짧은 말 + 행동. 흩어지면 요리 냄새로 돌아온다.
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const BOOK_KEY = 'afterlife-p31-book';
const BEAST = {
  wolf: { hp: 70, dmg: 10, cd: 1.0, speed: 6.4, range: 1.6, fight: true },
  boar: { hp: 120, dmg: 14, cd: 1.4, speed: 5.6, range: 1.9, fight: true, ride: true },
  lizard: { hp: 110, dmg: 9, cd: 1.2, speed: 4.8, range: 1.6, fight: true },
  toad: { hp: 60, dmg: 8, cd: 1.6, speed: 4.4, range: 7, fight: true, spit: true },
  deer: { hp: 50, dmg: 0, cd: 1, speed: 7.2, range: 0, fight: false },
};

export class Life31 extends Life30 {
  baseParams() { return P31; }
  addTilt() {} // 이 판에는 갈래 기울기가 없다
  makeUI() { return new UI31(this); }
  introText() { return '1일 · 세상이 마물에 삼켜졌다. 굴에 숨어 지내던 전사는 배가 고프다'; }

  freshState() {
    const s = super.freshState();
    let book = [];
    try { book = JSON.parse(localStorage.getItem(BOOK_KEY) || '[]'); } catch { book = []; }
    this.m31 = { eaten: new Set(), eatenAll: new Set(), empties: 0, mixes: 0, raws: 0, cooks: 0, eats: 0, deaths: 0, tames: 0, found: [], skills: 0, sick: 0, maxZone: 1, ending: null, kills: {}, sleeps: 0, wakes: 0, gifts: 0, upgrades: [] };
    this.spread = 0;
    return Object.assign(s, {
      player: { x: 0, z: 3.5, hp: this.p.playerHp },
      wood: 3, food: 0, herb: 0, gold: 0,
      ing: { deer: 1 }, dishes: [], belly: [], bellyN: this.p.bellyStart, sick: null, ess: 0,
      wide: {}, narrow: {}, recipes: book.filter((id) => RECIPES.some((r) => r.id === id)), bookCarried: book.length,
      favKnown: {}, dislike: {}, clues: [], campAt: 'cave', stash: {}, kept: [], tameLv: {}, strays: [],
    });
  }

  // ───────── 장면 ─────────
  initScene() {
    super.initScene();
    // 모닥불 빛(미리 만들어 두고 켜고 끈다: 빛 개수가 바뀌면 그림이 멈칫한다)
    this.firePool = [0, 1].map(() => { const l = new THREE.PointLight(0xff9a40, 0, 20, 1.6); l.position.y = -50; this.scene.add(l); return l; });
    this.softTex = softTexture();
    this.shots = [];
    this.smells = [];
    this.camfires = [];
    this.trophies = [];
    this.windA = 0;
  }

  // ───────── 세계 만들기 ─────────
  genWorld() {
    super.genWorld();
    const T = this.terrain;
    const r = rng(this.gameSeed + 313);
    const H = this.p.mapHalf - 4;
    const spot = (pred, dmin, dmax, away = [], minAway = 18) => {
      for (let k = 0; k < 6000; k++) {
        const a = r() * Math.PI * 2;
        const d = dmin + r() * (dmax - dmin);
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        if (Math.abs(x) > H - 4 || Math.abs(z) > H - 4) continue;
        if (T.inWater(x, z) || !pred(x, z)) continue;
        if (away.some((o) => Math.hypot(o.x - x, o.z - z) < minAway)) continue;
        return { x, z };
      }
      return { x: 20, z: 20 };
    };
    const inR = (...rg) => (x, z) => rg.includes(T.region(x, z));
    this.spotFn = spot;
    // 늑대 굴 둘은 숲에(늪은 보스 지역이다)
    const w1 = this.lairs.find((L) => L.id === 'w1');
    const w2 = this.lairs.find((L) => L.id === 'w2');
    for (const L of [w1, w2]) {
      if (T.region(L.x, L.z) === 'forest') continue;
      this.scene.remove(L.mesh);
      Object.assign(L, spot(inR('forest', 'meadow'), 22, 52, [this.den, L === w1 ? w2 : w1], 20));
      this.clearAround(L.x, L.z, 6);
      L.mesh = this.lairMesh(L);
    }
    const g1 = this.lairs.find((L) => L.id === 'g1');
    const all = () => [...this.lairs, this.den];
    const b1 = { id: 'b1', kind: 'boar', name: '멧돼지 진흙탕', icon: '🐗', ...spot(inR('meadow'), 20, 46, all(), 18) };
    const t1 = { id: 't1', kind: 'toad', name: '두꺼비 웅덩이', icon: '🐸', ...spot((x, z) => T.region(x, z) === 'bank' && T.riverD(x, z) > 0 && !T.crossingAt(x, z), 16, 56, all(), 14) };
    const a2 = { id: 'a2', kind: 'ashlizard', name: '잿비늘의 바위', icon: '🐉', ...spot(inR('rocks'), 34, 58, all(), 16) };
    const bs = { id: 'boss', kind: 'boss', name: '잿빛 포식자의 둥지', icon: '💀', ...spot(inR('marsh'), 34, 60, all(), 14) };
    for (const L of [b1, t1, a2, bs]) { this.clearAround(L.x, L.z, L.kind === 'boss' ? 9 : 6); L.mesh = this.lairMesh(L); this.lairs.push(L); }
    // 사슴 떼는 풀밭과 들판에만
    for (const h of this.herds) if (zoneOf(T.region(h.x, h.z)) !== 'z1') Object.assign(h, spot(inR('meadow', 'clearing'), 16, 40));
    // 캠프: 굴(0,0) · 무너진 망루(언덕) · 늪가 오두막(늪)
    const mid = T.crossings[1];
    const hutAt = spot((x, z) => T.region(x, z) === 'marsh' && T.riverD(x, z) < -7 && Math.abs(z - mid.z) < 18, 0, 62, [bs], 20);
    const towerAt = spot(inR('rocks'), 20, 40, [g1, a2], 14);
    this.camps = [
      { id: 'cave', name: '굴', icon: '🕳', x: 0, z: 0, zone: 'z1', active: true },
      { id: 'tower', name: '무너진 망루', icon: '🗼', zone: 'z2', active: false, ...towerAt },
      { id: 'hut', name: '늪가 오두막', icon: '🛖', zone: 'z3', active: false, ...hutAt },
    ];
    const cave = caveModel();
    cave.position.set(0, T.height(0, -3.4), -3.4);
    this.scene.add(cave);
    this.boulders.push({ x: 0, z: -4.6, r: 2.2 }, { x: -2.8, z: -4, r: 1.4 }, { x: 2.8, z: -4, r: 1.4 });
    for (const c of this.camps) {
      if (c.id === 'cave') continue;
      this.clearAround(c.x, c.z, 6);
      const g = c.id === 'tower' ? towerModel() : hutModel();
      g.position.set(c.x, T.height(c.x, c.z), c.z);
      this.scene.add(g);
      c.mesh = g;
      const fire = campfireModel();
      fire.position.set(c.x, T.height(c.x, c.z), c.z);
      fire.userData.flames.forEach((f) => { f.visible = false; });
      this.scene.add(fire);
      c.fire = fire;
      const light = new THREE.PointLight(0xffa040, 0, 26, 1.5);
      light.position.set(c.x, T.height(c.x, c.z) + 2.2, c.z);
      this.scene.add(light);
      c.light = light;
      const sign = this.textSprite(`${c.icon} ${c.name} · 캠프`, '#ffd27a');
      sign.position.set(c.x, T.height(c.x, c.z) + 4.6, c.z);
      this.scene.add(sign);
      c.sign = sign;
      this.boulders.push({ x: c.x, z: c.z - 2.5, r: 1.8 });
    }
    // 단서가 놓인 곳: 불탄 마을 터 · 밤의 잿빛 안개 · 망루 일지 · 잿빛 알
    const village = spot(inR('meadow'), 22, 40, [...all(), ...this.camps], 16);
    this.clearAround(village.x, village.z, 7);
    const ruins = ruinsModel();
    ruins.position.set(village.x, T.height(village.x, village.z), village.z);
    this.scene.add(ruins);
    const mist = spot((x, z) => ['meadow', 'bank', 'clearing'].includes(T.region(x, z)) && T.riverD(x, z) > 0 && T.riverD(x, z) < 22, 18, 44, [...all(), village], 12);
    const eggAt = { x: g1.x + 3.2, z: g1.z + 2.4 };
    const eggs = eggsModel();
    eggs.position.set(eggAt.x, T.height(eggAt.x, eggAt.z), eggAt.z);
    this.scene.add(eggs);
    const tw = this.camps[1];
    this.cluePts = [
      { id: 'village', x: village.x, z: village.z, r: 5, verb: '불탄 터를 살핀다' },
      { id: 'ashMist', x: mist.x, z: mist.z, r: 5, night: true, verb: '잿빛 안개를 들여다본다' },
      { id: 'tower', x: tw.x + 2.4, z: tw.z - 1.2, r: 2.4, verb: '망루 일지를 읽는다' },
      { id: 'ashEgg', x: eggAt.x, z: eggAt.z, r: 2.4, verb: '잿빛 알을 살핀다' },
    ];
    // 잿빛 안개: 밤에만 보이는 반딧불 무리
    const mg = new THREE.Group();
    const mm = new THREE.SpriteMaterial({ map: this.softTex, color: 0xb8a8d8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(mm);
      sp.scale.setScalar(0.6 + Math.random() * 0.8);
      sp.userData.ph = Math.random() * 6;
      sp.userData.r = 0.5 + Math.random() * 3;
      mg.add(sp);
    }
    mg.position.set(mist.x, T.height(mist.x, mist.z) + 1, mist.z);
    this.scene.add(mg);
    this.mistGroup = mg;
    this.mistMat = mm;
    // 잿빛 장막: 바위 언덕 고개(갈래 A) · 늪으로 가는 다리(갈래 B)
    this.gates = { A: this.buildGate('A'), B: this.buildGate('B') };
    // 보스 경고 고리
    this.slamRing = new THREE.Mesh(new THREE.RingGeometry(0.2, 1, 48), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.slamRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.slamRing);
    // 껍질(무적) 빛
    this.shellMesh = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.scene.add(this.shellMesh);
    this.rebuildGrid();
  }

  // 굴 모양: 도마뱀 둥지 · 멧돼지 진흙탕 · 두꺼비 웅덩이 · 잿비늘의 바위 · 보스 둥지
  lairMesh(L) {
    if (L.kind === 'goblin') { L.kind = 'lizard'; L.name = '도마뱀 둥지'; L.icon = '🦎'; }
    if (!['lizard', 'boar', 'toad', 'ashlizard', 'boss'].includes(L.kind)) return super.lairMesh(L);
    const T = this.terrain;
    const g = new THREE.Group();
    const y = T.height(L.x, L.z);
    const rockM = new THREE.MeshStandardMaterial({ color: L.kind === 'ashlizard' || L.kind === 'boss' ? 0x4a4450 : 0x8a7a62, roughness: 0.9, flatShading: true });
    if (L.kind === 'lizard' || L.kind === 'ashlizard') {
      for (let i = 0; i < (L.kind === 'ashlizard' ? 9 : 6); i++) {
        const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
        const slab = new THREE.Mesh(new THREE.BoxGeometry(1.4 + Math.random(), 0.35, 1 + Math.random() * 0.6), rockM);
        slab.position.set(Math.cos(a) * 2.8, 0.18, Math.sin(a) * 2.8);
        slab.rotation.y = Math.random() * 3;
        slab.castShadow = true;
        g.add(slab);
      }
      if (L.kind === 'ashlizard') {
        const glow = new THREE.MeshBasicMaterial({ color: 0x8a6ad0, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
        for (let i = 0; i < 6; i++) {
          const cr = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 2 + Math.random() * 2), glow);
          cr.rotation.x = -Math.PI / 2;
          cr.rotation.z = Math.random() * 3;
          cr.position.set((Math.random() - 0.5) * 5, 0.06, (Math.random() - 0.5) * 5);
          g.add(cr);
        }
      }
    } else if (L.kind === 'boar') {
      const mud = new THREE.Mesh(new THREE.CircleGeometry(3.4, 24), new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.35, metalness: 0.1 }));
      mud.rotation.x = -Math.PI / 2;
      mud.position.y = 0.05;
      g.add(mud);
      const logM = new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 1, flatShading: true });
      for (let i = 0; i < 3; i++) {
        const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 2.4, 6), logM);
        lg.rotation.z = Math.PI / 2;
        lg.rotation.y = Math.random() * 3;
        lg.position.set((Math.random() - 0.5) * 5, 0.22, (Math.random() - 0.5) * 5);
        lg.castShadow = true;
        g.add(lg);
      }
    } else if (L.kind === 'toad') {
      const pond = new THREE.Mesh(new THREE.CircleGeometry(3, 24), new THREE.MeshStandardMaterial({ color: 0x2a4a4a, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.9 }));
      pond.rotation.x = -Math.PI / 2;
      pond.position.y = 0.06;
      g.add(pond);
      const padM = new THREE.MeshStandardMaterial({ color: 0x4a8a3a, roughness: 0.8 });
      for (let i = 0; i < 6; i++) {
        const pad = new THREE.Mesh(new THREE.CircleGeometry(0.35, 10), padM);
        pad.rotation.x = -Math.PI / 2;
        pad.position.set((Math.random() - 0.5) * 4, 0.08, (Math.random() - 0.5) * 4);
        g.add(pad);
      }
    } else if (L.kind === 'boss') {
      const pit = new THREE.Mesh(new THREE.CircleGeometry(7, 32), new THREE.MeshBasicMaterial({ color: 0x14101a, transparent: true, opacity: 0.8, depthWrite: false }));
      pit.rotation.x = -Math.PI / 2;
      pit.position.y = 0.05;
      g.add(pit);
      const ashM = new THREE.MeshStandardMaterial({ color: 0x6a6070, emissive: 0x2a1a3a, roughness: 0.9, flatShading: true });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2 + Math.random() * 2.5, 5), ashM);
        sp.position.set(Math.cos(a) * 7.5, 1, Math.sin(a) * 7.5);
        sp.rotation.set((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5);
        sp.castShadow = true;
        g.add(sp);
      }
      const light = new THREE.PointLight(0x9a6aff, 0, 22, 1.6);
      light.position.y = 2;
      g.add(light);
      L.light = light;
      L.fire = new THREE.Object3D();
    }
    const bones = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.7 });
    for (let i = 0; i < 4; i++) {
      const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 5), bones);
      bone.position.set((Math.random() - 0.5) * 4, 0.06, (Math.random() - 0.5) * 4);
      bone.rotation.set(Math.PI / 2, Math.random() * 6, 0);
      g.add(bone);
    }
    const col = { lizard: '#9ad08a', boar: '#d8a870', toad: '#b0e04a', ashlizard: '#c8a8ff', boss: '#ff8a8a' }[L.kind];
    const sign = this.textSprite(`${L.icon} ${L.name}`, col);
    sign.position.y = L.kind === 'boss' ? 7 : 4;
    g.add(sign);
    L.sign = sign;
    g.position.set(L.x, y, L.z);
    this.scene.add(g);
    return g;
  }

  // 잿빛 장막: 갈래 A는 바위 언덕 경계를 따라, 갈래 B는 강을 건너는 곳마다
  buildGate(id) {
    const T = this.terrain;
    const pts = [];
    if (id === 'A') {
      const H = this.p.mapHalf - 3;
      const step = 2.5;
      for (let x = -H; x <= H; x += step) for (let z = -H; z <= H; z += step) {
        if (T.region(x, z) !== 'rocks') continue;
        const out = [[step, 0], [-step, 0], [0, step], [0, -step]].some(([dx, dz]) => { const rg = T.region(x + dx, z + dz); return rg !== 'rocks' && rg !== 'bank'; });
        if (!out) continue;
        if (pts.some((p) => Math.hypot(p.x - x, p.z - z) < 3.4)) continue;
        pts.push({ x, z });
      }
    } else {
      for (const c of T.crossings) {
        const x0 = T.riverX(c.z) + this.p.riverW / 2 + 1.4;
        for (let k = -1; k <= 1; k++) pts.push({ x: x0, z: c.z + k * 1.3 });
      }
    }
    const mat = new THREE.SpriteMaterial({ map: this.softTex, color: id === 'A' ? 0x8a8098 : 0x9a88b0, transparent: true, opacity: 0.55, depthWrite: false });
    const sprites = [];
    for (const p of pts) {
      for (let k = 0; k < 2; k++) {
        const sp = new THREE.Sprite(mat);
        sp.scale.setScalar(3.6 + Math.random() * 1.6);
        sp.position.set(p.x + (Math.random() - 0.5), T.height(p.x, p.z) + 1.2 + k * 1.6, p.z + (Math.random() - 0.5));
        sp.userData.y0 = sp.position.y;
        sp.userData.ph = Math.random() * 6;
        this.scene.add(sp);
        sprites.push(sp);
      }
    }
    // 표지: 가장 가까운 곳에 하나
    const near = pts.slice().sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0] || { x: 10, z: 0 };
    const zone = id === 'A' ? ZONES.z2 : ZONES.z3;
    const sign = this.textSprite(`🔒 ${zone.name} · 단서 ${this.p.gateNeed}개(갈래 ${id})`, '#d8c8ff');
    sign.position.set(near.x, T.height(near.x, near.z) + 4.2, near.z);
    this.scene.add(sign);
    return { id, pts, sprites, mat, sign, open: false, fade: 1 };
  }

  // ───────── 사람: 생존자 둘 ─────────
  makePeople() {
    const T = this.terrain;
    const avoid = [...this.lairs, this.den, ...this.camps];
    this.npcs = SURVIVORS.map((S, i) => {
      const job = JOBS.find((j) => j.id === S.job);
      const pred = i === 0 ? (x, z) => ['forest', 'meadow'].includes(T.region(x, z)) : (x, z) => ['meadow', 'clearing', 'bank'].includes(T.region(x, z)) && T.riverD(x, z) > 4;
      const at = this.spotFn(pred, 18, 34, avoid, 15);
      return {
        id: `n${i}`, sid: S.id, S, name: S.name, persona: S.persona, trait: TRAITS[S.persona], job, branch: job.branch, goal: S.goal,
        x: at.x, z: at.z, home: { ...at }, face: 0,
        hp: this.p.npcHp, maxHp: this.p.npcHp, alive: true, left: false, joined: false, down: false, downT: 0,
        needs: { hunger: 20 + i * 15, social: 10 },
        inv: { wood: 0, food: 1, herb: i === 1 ? 2 : 0, gold: 0 },
        rel: { player: 0 }, weapon: 0, gang: null, met: false, known: false,
        act: { type: 'wander' }, thought: '', icon: '', cd: 0, think: Math.random(), offer: null, flags: {}, prog: 0,
      };
    });
    for (const n of this.npcs) this.npcMesh(n);
    this.rebuildGrid();
  }

  // ───────── 하루 ─────────
  startDay(d) {
    const s = this.s;
    s.day = d;
    s.phase = 'day';
    s.t = 0;
    s.gain = { courage: 0, guard: 0, purify: 0 };
    s.avoided = [];
    s.debt = 0;
    this.encs = [];
    if (!this.npcs) {
      this.news = [];
      this.sitSeen = new Set();
      this.deaths = 0;
      this.makePeople();
      this.alpha = this.spawn('alpha', this.den.x, this.den.z);
      this.alpha.role = 'alpha';
      this.alpha.lair = { x: this.den.x, z: this.den.z, kind: 'alpha' };
      this.alpha.state = 'rest';
      this.alpha.hunger = 20;
      while (this.deer.length < this.p.deer) this.addDeer();
      for (const L of this.lairs) {
        L.members = [];
        if (L.kind === 'toad') continue;
        const n = this.lairCap(L);
        for (let i = 0; i < n; i++) this.spawnResident(L);
      }
    }
    this.packT = 1e9;
    for (const n of this.live()) { n.shelter = false; n.flags.shelterAsked = false; }
    const wr = rng(this.gameSeed + d * 7919);
    const opts = WEATHER_BY_DAY31[Math.min(d - 1, WEATHER_BY_DAY31.length - 1)];
    this.weatherId = pick(wr, opts);
    this.weatherNext = wr() < 0.45 ? pick(wr, ['clear', 'cloudy', 'rain', 'fog']) : this.weatherId;
    this.lightningT = this.p.lightningEvery * (0.4 + wr());
    this.windA = wr() * Math.PI * 2;
    this.ev('day', { weather: this.weatherId });
    this.ui.render();
  }

  lairCap(L) {
    if (L.dead) return 0;
    const caps = LAIR_CAP[L.kind] || [2];
    return caps[Math.min((this.s?.day || 1) - 1 + this.spread, caps.length - 1)];
  }

  toDusk() {
    const s = this.s;
    s.phase = 'dusk';
    s.t = 0;
    sfx.dusk();
    this.ui.toast(s.day === 1 ? '해질녘 · 밤이면 늑대가 깨어나 냄새를 쫓는다 — 불 곁에서 Z로 잘 수 있다' : '해질녘 · 낮 짐승은 둥지로, 밤 짐승은 굴 밖으로', 3.5);
  }

  toNight() {
    const s = this.s;
    s.phase = 'night';
    s.t = 0;
    this.spawnQueue = [];
    sfx.night();
    // 배고픈 밤 짐승은 가장 진한 냄새를 쫓아 나선다
    for (const m of this.monsters) {
      if (m.role !== 'resident' || !NOCTURNAL.has(m.type)) continue;
      if (m.hunger > this.p.nightRaidHunger) {
        const src = this.smells.filter((o) => o.amt > 6 && dist(o, m) < 80).sort((a, b) => b.amt - a.amt)[0];
        m.sleep = false;
        if (src) { m.state = 'smell'; m.smellSrc = src; m.stateT = 0; } else { m.state = 'patrol'; m.stateT = 0; }
      }
    }
    this.ev('night', {});
  }

  dawn() {
    const s = this.s;
    for (const m of [...this.monsters]) {
      if (m.type === 'toad' && m.state !== 'fight') { this.removeMonster(m); continue; }
      if (m.state === 'smell' || m.state === 'raid') { m.state = 'retreat'; m.stateT = 0; }
    }
    for (const c of s.comps) if (c.down) { c.down = false; c.hp = c.maxHp * 0.5; }
    for (const b of this.bushes) { b.n = this.p.berryMax; b.berries.forEach((be) => { be.visible = true; }); }
    this.startDay(s.day + 1);
    const born = this.breed(2);
    const herdN = Math.min(this.p.deerBreed, this.p.deerCap - this.deer.length);
    for (let i = 0; i < herdN; i++) this.addDeer();
    sfx.dawn();
    this.ui.toast(`${s.day}일 새벽${born.length ? ` · ${born.join(' · ')}` : ''}${herdN > 0 ? ` · 🦌 +${herdN}` : ''}`, 3);
  }

  // 굴마다 새끼가 는다
  breed(max) {
    const born = [];
    for (const L of this.lairs) {
      if (L.kind === 'toad' || L.kind === 'boss' || L.dead) continue;
      L.members = (L.members || []).filter((m) => this.monsters.includes(m));
      const cap = this.lairCap(L);
      let add = 0;
      while (L.members.length < cap && add < max) { this.spawnResident(L); add++; }
      if (add) born.push(`${L.icon} +${add}`);
    }
    return born;
  }

  // ───────── 마물 ─────────
  spawn(type, x, z, opt = {}) {
    const m = super.spawn(type, x, z, opt);
    const d = MON31[m.type];
    if (d && m.type !== 'alpha') { m.def = { ...d }; m.hp = d.hp; }
    if (m.type === 'boss') { m.def.hp = this.p.bossHp; m.def.dmg = this.p.bossDmg; m.hp = m.def.hp; }
    return m;
  }

  spawnResident(L) {
    const m = super.spawnResident(L);
    if (L.kind === 'boss') { m.role = 'boss'; m.state = 'rest'; this.bossM = m; }
    if (L.kind === 'ashlizard') m.hunger = 0;
    return m;
  }

  reskin(m) {
    const mk = { boar: () => boarModel(), lizard: () => lizardModel(), toad: () => toadModel(), ashlizard: () => lizardModel(0x5a5560, true), boss: () => bossModel() }[m.type];
    if (!mk) { super.reskin(m); return; }
    const old = m.mesh;
    const g = mk();
    if (m.type === 'ashlizard') g.scale.setScalar(1.6);
    if (m.type === 'boss') g.scale.setScalar(1.2);
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex('💤'), depthTest: false, transparent: true }));
    icon.scale.set(0.8, 0.8, 1);
    icon.position.y = m.type === 'boss' ? 4 : 1.9;
    icon.renderOrder = 10;
    icon.visible = false;
    g.add(icon);
    g.userData.icon = icon;
    g.position.copy(old.position);
    this.scene.remove(old);
    this.scene.add(g);
    m.mesh = g;
    m.mat = g.userData.mat;
  }

  removeMonster(m) {
    this.scene.remove(m.mesh);
    this.monsters = this.monsters.filter((o) => o !== m);
    const L = m.lair || m.home;
    if (L?.members) L.members = L.members.filter((o) => o !== m);
  }

  // 생태 위에 얹는 것: 낮·밤 습성 · 냄새 쫓기 · 겁먹음 · 보스
  brainResident(m, dt, people, comps, night) {
    if (m.role === 'boss') { this.brainBoss(m, dt); return; }
    const p = this.p;
    if (m.type !== 'wolf' && m.type !== 'alpha') m.hunger = Math.max(0, m.hunger - (p.wolfHunger - (p[`${m.type}Hunger`] ?? p.wolfHunger)) * dt);
    if (m.fearT > 0) {
      m.fearT -= dt;
      const pl = this.s.player;
      const a = Math.atan2(m.z - pl.z, m.x - pl.x);
      this.stepM(m, m.x + Math.cos(a) * 6, m.z + Math.sin(a) * 6, 1.25, dt);
      this.setMIcon(m, 'fear');
      return;
    }
    if (m.state === 'smell') { this.brainSmell(m, dt, people, comps); return; }
    const home = m.lair || m.home;
    // 낮 짐승은 밤에 둥지에서 잔다 · 밤 짐승은 낮에 굴에서 쉰다(배고프면 나온다)
    if (DIURNAL.has(m.type) && night && ['rest', 'patrol', 'hunt'].includes(m.state)) {
      const intr = this.intruder(m, 3.2, people, comps);
      if (!intr) {
        m.state = 'rest'; m.sleep = true; this.setMIcon(m, 'rest');
        if (home && dist(m, home) > 2.5) { m.sleep = false; this.stepM(m, home.x, home.z, 0.7, dt); }
        return;
      }
    }
    if (NOCTURNAL.has(m.type) && !night && m.state === 'rest' && m.hunger < 72) {
      const intr = this.intruder(m, p.territoryR * 0.45, people, comps);
      if (!intr) {
        m.sleep = true; m.stateT = 0; this.setMIcon(m, 'rest');
        if (home && dist(m, home) > 2.5) { m.sleep = false; this.stepM(m, home.x, home.z, 0.6, dt); }
        return;
      }
    }
    // 냄새: 배고프면 바람을 타고 온 냄새를 쫓는다
    m.sniffT = (m.sniffT ?? Math.random()) - dt;
    if (m.sniffT <= 0) {
      m.sniffT = 0.8 + Math.random() * 0.6;
      const can = !['alpha', 'ashlizard'].includes(m.type) && (m.state === 'rest' || m.state === 'patrol') && m.hunger > p.smellHunger && (night || !NOCTURNAL.has(m.type)) && !(DIURNAL.has(m.type) && night);
      if (can) {
        const src = this.smellAt(m.x, m.z);
        if (src && Math.random() < 0.55) {
          m.state = 'smell'; m.smellSrc = src; m.stateT = 0; m.sleep = false;
          if (dist(m, this.s.player) < 45) this.sit('smell', null, `${m.def.name}가 고개를 든다 — 요리 냄새를 맡았다`, { at: m });
        }
      }
    }
    super.brainResident(m, dt, people, comps, night);
  }

  brainSmell(m, dt, people, comps) {
    const src = m.smellSrc;
    m.sleep = false;
    if (!src || !this.smells.includes(src) || src.amt < 2 || m.stateT > 70) { m.state = 'patrol'; m.stateT = 0; return; }
    const intr = this.intruder(m, 8, people, comps);
    if (intr) { m.state = 'fight'; m.tgt = intr.o; m.stateT = 0; return; }
    this.setMIcon(m, 'smell');
    if (dist(m, src) > 2.2) this.stepM(m, src.x, src.z, 0.95, dt);
    else { m.sniff = (m.sniff || 0) + dt; m.face += dt * 2; if (m.sniff > 6) { m.sniff = 0; m.state = 'patrol'; m.stateT = 0; } }
  }

  // 보스: 쫓아와 물고, 땅을 내려찍고(경고 고리), 내려찍은 뒤엔 쓰러져 있다. 반쯤 다치면 잿빛 늑대를 부른다
  brainBoss(m, dt) {
    const pl = this.s.player;
    const L = m.lair || m.home;
    const d = dist(m, pl);
    m.slamCd = (m.slamCd ?? 6) - dt;
    if (m.stunT > 0) { m.stunT -= dt; this.setMIcon(m, 'rest'); m.crouch = true; return; }
    m.crouch = false;
    if (m.slamT > 0) {
      m.slamT -= dt;
      this.setMIcon(m, 'slam');
      m.wind = 0;
      if (m.slamT <= 0) {
        sfx.slam();
        this.shake = Math.max(this.shake, 0.9);
        this.fx.ring(m.x, m.z, 0xff6a4a, 6, 0.5);
        this.fx.emit(40, { x: m.x, z: m.z, y: 0.3, spread: 4, color: 0x8a8090, speed: 6, up: 2, gravity: 4, life: 0.8, size: 0.8 });
        if (d < 5.4) this.hurtPlayer(30);
        for (const c of this.s.comps) if (!c.down && dist(c, m) < 5.4) this.hurtComp(c, 24);
        m.stunT = this.weakKnown(WEAK[1].need) ? 2.5 : 0.8;
      }
      return;
    }
    const awake = d < 24 || m.hp < m.def.hp;
    if (!awake) {
      m.sleep = true; this.setMIcon(m, 'rest');
      if (L && dist(m, L) > 2) { m.sleep = false; this.stepM(m, L.x, L.z, 0.6, dt); } else m.hp = Math.min(m.def.hp, m.hp + 4 * dt);
      return;
    }
    m.sleep = false;
    if (!m.roared) { m.roared = true; sfx.roar(); this.ui.boss(true); this.ui.toast('💀 잿빛 포식자가 깨어났다', 2.5); }
    if (!m.called && m.hp < m.def.hp * 0.5) {
      m.called = true;
      sfx.roar();
      for (let i = 0; i < 2; i++) {
        const w = this.spawn('wolf', m.x + (i ? 3 : -3), m.z + 2);
        w.role = 'resident'; w.lair = L; w.home = L; w.state = 'fight'; w.tgt = pl; w.hunger = 90;
        w.mat.color.setHex(0x6a6070);
      }
      this.ui.toast('💀 잿빛 포식자가 울부짖자 잿빛 늑대가 나타났다', 2.5);
    }
    if (d > 40) { this.stepM(m, L.x, L.z, 0.8, dt); return; }
    if (m.slamCd <= 0 && d < 8) { m.slamCd = 7 + Math.random() * 2; m.slamT = 1.2; m.slamX = m.x; m.slamZ = m.z; sfx.growl(0); return; }
    this.setMIcon(m, 'fight');
    this.attack(m, pl, dt);
  }

  // 약점(WEAK): 단서를 모을수록 보스를 더 안다
  weakKnown(need) { return this.s.clues.length >= need; }

  bossMult(m) {
    let k = 1;
    if (m.stunT > 0 && this.weakKnown(WEAK[1].need)) k *= 1.5;
    if (this.weakKnown(WEAK[2].need)) k *= 1.5;
    return k;
  }

  hurtMonster(m, dmg, byMe) {
    if (m.type === 'boss') dmg *= this.bossMult(m);
    const alive = m.hp > 0 && this.monsters.includes(m);
    if (byMe && this.inSlash && this.stats?.poison > 0) { m.poisonT = 4; m.poisonDps = Math.max(m.poisonDps || 0, this.stats.poison); }
    super.hurtMonster(m, dmg, byMe);
    if (alive && !this.monsters.includes(m)) this.onMonsterDeath(m, byMe);
  }

  onMonsterDeath(m, byMe) {
    const sh = this.shadows[this.shadows.length - 1];
    if (sh && Math.hypot(sh.x - m.x, sh.z - m.z) < 0.5) { this.scene.remove(sh.mesh); this.shadows.pop(); }
    const L = m.lair || m.home;
    if (L?.members) L.members = L.members.filter((o) => o !== m);
    const src = m.type;
    this.m31.kills[src] = (this.m31.kills[src] || 0) + 1;
    if (src === 'boss') { this.bossDown(m); return; }
    if (src === 'ashlizard' && L) L.dead = true;
    const F = FOOD[src];
    if (!F) return;
    if (F.boss) {
      // 우두머리의 심장: 다른 짐승이 먹지 못하게 따로 둔다
      const mesh = this.trophyMesh(F);
      mesh.position.set(m.x, this.terrain.height(m.x, m.z), m.z);
      this.scene.add(mesh);
      this.trophies.push({ x: m.x, z: m.z, src, mesh });
      this.fx.pillar(m.x, m.z, F.color, 18, 2);
      this.ui.toast(`${F.icon} ${MON31[src]?.name || '늑대왕'}이 쓰러졌다 — 심장을 챙기자(E)`, 3);
    } else {
      const c = this.addCarcass(m.x, m.z, MON31[src]?.color ?? 0x8a5a30, src);
      c.meat = 2;
    }
    if (byMe) this.gainEss(F.gold, m.x, m.z);
  }

  trophyMesh(F) {
    const g = new THREE.Group();
    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshStandardMaterial({ color: F.color, emissive: F.color, emissiveIntensity: 0.8, roughness: 0.4 }));
    heart.position.y = 0.6;
    g.add(heart);
    g.userData.heart = heart;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.8, 24), new THREE.MeshBasicMaterial({ color: F.color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);
    return g;
  }

  addCarcass(x, z, color, src = 'deer') {
    const c = super.addCarcass(x, z, color);
    c.src = src;
    return c;
  }

  hurtDeer(d, dmg, by) {
    if (!this.deer.includes(d)) return false;
    d.hp -= dmg;
    d.flash = 0.1;
    this.fx.hit(d.x, d.z, 0x9a6a3a);
    if (d.hp > 0) return false;
    this.scene.remove(d.mesh);
    this.deer = this.deer.filter((o) => o !== d);
    this.fx.emit(14, { x: d.x, z: d.z, y: 0.8, color: 0xffd27a, speed: 3, up: 3, life: 0.6, size: 0.35 });
    if (by === 'player') { this.gainEss(FOOD.deer.gold, d.x, d.z); this.m31.kills.deer = (this.m31.kills.deer || 0) + 1; } else if (by?.inv) by.inv.food += 2;
    this.addCarcass(d.x, d.z, 0x8a5a30, 'deer').meat = by === 'player' ? 2 : 1;
    return true;
  }

  gainEss(n, x, z) {
    if (!n) return;
    this.s.ess += n;
    if (x != null) this.ui.float(x, 2.4, z, `🔸+${n}`, '#ffb070');
  }

  // ───────── 냄새 ─────────
  addSmell(x, z, amt) {
    let src = this.smells.find((o) => Math.hypot(o.x - x, o.z - z) < 6);
    if (!src) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.softTex, color: 0xd8904a, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      src = { x, z, amt: 0, mesh };
      this.smells.push(src);
      if (this.smells.length > 6) { const w = this.smells.sort((a, b) => b.amt - a.amt).pop(); this.scene.remove(w.mesh); }
    }
    src.amt = Math.min(140, src.amt + amt);
    src.lastAdd = this.clock;
    return src;
  }

  // 냄새 구름: 바람 부는 쪽으로 늘어진 타원
  plume(src) {
    const eff = src.amt * (1 - this.p.smellRain * this.wx.rain);
    const R = Math.min(this.p.smellMax, this.p.smellBase + eff * this.p.smellPerAmt);
    const k = clamp(this.wx.wind, 0.05, 1);
    const wx = Math.cos(this.windA);
    const wz = Math.sin(this.windA);
    return { cx: src.x + wx * R * 0.5 * k, cz: src.z + wz * R * 0.5 * k, a: R * (0.65 + 0.6 * k), b: R * (0.6 - 0.15 * k), wx, wz, R, eff };
  }

  smellAt(x, z) {
    let best = null;
    for (const s of this.smells) {
      const P = this.plume(s);
      if (P.eff < 4) continue;
      const dx = x - P.cx;
      const dz = z - P.cz;
      const u = (dx * P.wx + dz * P.wz) / P.a;
      const v = (-dx * P.wz + dz * P.wx) / P.b;
      if (u * u + v * v <= 1 && (!best || s.amt > best.amt)) best = s;
    }
    return best;
  }

  updateSmells(dt) {
    for (const s of [...this.smells]) {
      const fireNear = this.camfires.some((f) => dist(f, s) < 3) || this.camps.some((c) => c.active && dist(c, s) < 3);
      s.amt *= Math.exp(-dt / (this.p.smellDecay * (fireNear ? 1 : 0.5)));
      if (s.amt < 1 && this.clock - (s.lastAdd || 0) > 2) { this.scene.remove(s.mesh); this.smells = this.smells.filter((o) => o !== s); continue; }
      const P = this.plume(s);
      s.mesh.position.set(P.cx, this.terrain.height(s.x, s.z) + 0.25, P.cz);
      s.mesh.scale.set(P.a, P.b, 1);
      s.mesh.rotation.z = -Math.atan2(P.wz, P.wx);
      s.mesh.material.opacity = clamp(P.eff / 120, 0.03, 0.09) * (this.s.phase === 'day' ? 1 : 0.6);
      // 바람을 타고 흐르는 냄새 줄기
      if (Math.random() < dt * Math.min(8, P.eff / 6)) {
        const t = Math.random();
        this.fx.emit(1, { x: s.x + P.wx * P.a * t * 1.3, z: s.z + P.wz * P.a * t * 1.3, y: 1 + Math.random() * 1.5, spread: P.b * 0.6, color: 0xe8b070, color2: 0x6a4020, speed: 0.3, up: 0.4, gravity: -0.2, drag: 0.3, life: 2.4, size: 0.9, vx: P.wx * 1.2, vz: P.wz * 1.2 });
      }
    }
  }

  // ───────── 먹기 · 요리 ─────────
  bagCount() {
    const s = this.s;
    return Object.values(s.ing).reduce((a, b) => a + b, 0) + s.dishes.length;
  }

  bagCap() { return 10 + (this.s.comps.some((c) => c.type === 'boar') ? 6 : 0); }

  addIng(k, n = 1) {
    const s = this.s;
    if (this.bagCount() + n > this.bagCap()) { sfx.deny(); this.ui.toast('짐이 가득하다 — 먹거나 캠프에 맡기자', 1.6); return false; }
    s.ing[k] = (s.ing[k] || 0) + n;
    this.ui.bagPop?.(k);
    return true;
  }

  // 한 칸 분량의 힘: srcs 재료 목록, raw 날것
  portion(srcs, raw, recipe) {
    const p = this.p;
    const nw = this.s.narrow;
    const power = {};
    const mult = srcs.length > 1 ? p.mixMult + 0.1 * (nw.mixB || 0) : raw ? p.rawMult + 0.1 * (nw.rawB || 0) : 1;
    for (const k of srcs) for (const [key, v] of Object.entries(FOOD[k].power)) power[key] = (power[key] || 0) + v * mult;
    let slow = 0;
    if (recipe) for (const [key, v] of Object.entries(recipe.bonus)) { if (key === 'slow') slow += v; else power[key] = (power[key] || 0) + v; }
    const fam = srcs.find((k) => FOOD[k].skill) || null;
    const F = srcs.map((k) => FOOD[k]);
    const name = recipe ? recipe.name : srcs.length > 1 ? `${F[0].short}·${F[1].short} 섞어 구이` : raw ? `날 ${F[0].name}` : F[0].meat ? `구운 ${F[0].short}` : F[0].name;
    return { srcs: [...srcs], raw: !!raw, recipe: recipe?.id || null, name, icon: F.map((f) => f.icon).join(''), css: F[0].css, power, skill: fam ? FOOD[fam].skill : null, fam, slow, cure: srcs.includes('herb') };
  }

  // 지금 힘: 배 칸 + 강화
  calcStats() {
    const s = this.s;
    const st = { spd: 0, atk: 0, def: 0, regen: 0, poison: 0 };
    for (const b of s.belly) {
      const k = this.slotK(b);
      for (const [key, v] of Object.entries(b.power)) if (key in st) st[key] += v * k;
    }
    st.atk += 0.1 * (s.narrow.atkS || 0);
    return st;
  }

  slotK(b) { return this.p.digestFloor + (1 - this.p.digestFloor) * clamp(b.amount, 0, 1); }

  maxHp() { const s = this.s; return P31.playerHp + 20 * (s.wide.hp || 0) + 10 * (s.narrow.hpS || 0); }

  // 먹기: who는 'me' 또는 동료 id. replace는 칸이 찼을 때 비울 칸
  eat(item, who = 'me', replace = null) {
    const s = this.s;
    let por;
    if (item.dish != null) {
      const d = s.dishes[item.dish];
      if (!d) return false;
      por = d;
      s.dishes.splice(item.dish, 1);
    } else {
      const k = item.raw;
      if (!(s.ing[k] > 0)) return false;
      s.ing[k]--;
      if (!s.ing[k]) delete s.ing[k];
      por = this.portion([k], FOOD[k].meat, null);
    }
    sfx.chomp();
    const pl = s.player;
    if (who !== 'me') {
      const c = s.comps.find((o) => o.id === who);
      if (!c) return false;
      c.belly = { ...por, amount: 1 };
      if (c.kind === 'person') { c.rel = (c.rel || 0) + 8; this.m31.gifts++; }
      this.fx.ring(c.x, c.z, 0xffd27a, 2.2, 0.5);
      this.ui.float(c.x, 2.4, c.z, `${por.icon} ${c.name}가 먹었다`, por.css);
      this.ev('feed', { who: c.name, srcs: por.srcs });
      this.ui.render();
      return true;
    }
    const slot = { ...por, amount: 1, cd: 0, id: `b${this.clock.toFixed(2)}${Math.random().toString(36).slice(2, 5)}` };
    if (s.belly.length < s.bellyN) s.belly.push(slot);
    else {
      const i = replace ?? 0;
      const old = s.belly[i];
      if (old && old.amount > 0.05) { this.m31.empties++; this.ev('empty', { name: old.name, left: Math.round(old.amount * 100) }); }
      s.belly[i] = slot;
    }
    this.m31.eats++;
    for (const k of por.srcs) if (MEATS.includes(k)) this.m31.eaten.add(k);
    for (const k of por.srcs) this.m31.eatenAll.add(k);
    if (por.raw && por.srcs.some((k) => FOOD[k].meat)) this.m31.raws++;
    this.ev('eat', { srcs: por.srcs, raw: por.raw, recipe: por.recipe });
    // 먹은 힘이 몸에 도는 모습
    const col = new THREE.Color(por.css).getHex();
    this.fx.emit(26, { x: pl.x, z: pl.z, y: 0.4, spread: 1.2, color: col, color2: 0xffffff, speed: 1.2, up: 3.5, gravity: -1, life: 1, size: 0.5, drag: 0.6 });
    this.fx.ring(pl.x, pl.z, col, 2.6, 0.5);
    const txt = Object.entries(por.power).map(([k, v]) => this.powerText(k, v)).join(' ');
    this.ui.float(pl.x, 2.6, pl.z, `${por.icon} ${txt}`, por.css);
    // 날것의 탈
    if (por.raw && !por.cure && por.srcs.some((k) => FOOD[k].meat)) {
      const chance = this.p.rawSick * (1 - 0.15 * (s.wide.gut || 0));
      if (Math.random() < chance) {
        s.sick = { kind: Math.random() < 0.5 ? 'poison' : 'slow', t: this.p.sickTime };
        this.m31.sick++;
        sfx.sick();
        this.ui.toast(s.sick.kind === 'poison' ? '🤢 탈이 났다 — 배 속이 쓰려 체력이 조금씩 준다' : '🤢 탈이 났다 — 몸이 무겁다(느려짐)', 2.4);
      }
    }
    // 우두머리의 심장: 처음 먹으면 배 칸이 늘고 기억(단서)이 보인다
    for (const k of por.srcs) {
      if (!FOOD[k].boss) continue;
      const flag = `ate_${k}`;
      if (!s[flag]) {
        s[flag] = true;
        if (s.bellyN < this.p.bellyMax) { s.bellyN++; this.ui.banner('배 칸 +1', `${FOOD[k].name}을 처음 먹었다 — 이제 ${s.bellyN}칸`, '#ffd27a'); }
        this.gainClue(k === 'alpha' ? 'alphaMem' : 'ashMem');
      }
    }
    if (s.sick && por.cure) s.sick = null;
    this.ui.render();
    return true;
  }

  powerText(k, v) {
    const pct = (x) => `${x > 0 ? '+' : ''}${Math.round(x * 100)}%`;
    return { spd: `이동${pct(v)}`, atk: `공격${pct(v)}`, def: `받는피해-${Math.round(v * 100)}%`, regen: `회복+${v.toFixed(1)}/초`, poison: `독${v.toFixed(0)}/초` }[k] || '';
  }

  nearFireSpot() {
    const pl = this.s.player;
    const camp = this.camps.find((c) => c.active && dist(c, pl) < 3.6);
    if (camp) return { x: camp.x, z: camp.z, camp };
    const f = this.camfires.find((o) => dist(o, pl) < 2.8);
    if (f) return { x: f.x, z: f.z, fire: f };
    return null;
  }

  // 굽기 시작: a(+b). 불에서 멀어지면 멈춘다
  startCook(a, b) {
    const s = this.s;
    const at = this.nearFireSpot();
    if (!at) return false;
    const rec = b ? recipeOf(a, b) : null;
    if (rec?.kitchen && !at.camp) { sfx.deny(); this.ui.toast(`${rec.name}은 캠프 부엌에서만 만들 수 있다`, 2); return false; }
    for (const k of [a, b].filter(Boolean)) { if (!(s.ing[k] > 0)) return false; }
    for (const k of [a, b].filter(Boolean)) { s.ing[k]--; if (!s.ing[k]) delete s.ing[k]; }
    const sk = skewerModel(new THREE.Color(FOOD[a].css).multiplyScalar(0.8).getHex());
    sk.position.set(at.x, this.terrain.height(at.x, at.z) + 1.25, at.z);
    this.scene.add(sk);
    const T = this.p.cookTime * (1 - 0.3 * (s.narrow.cookK || 0));
    this.cooking = { a, b, t: 0, T, at, mesh: sk, kitchen: !!at.camp };
    this.ui.render();
    return true;
  }

  updateCook(dt) {
    const c = this.cooking;
    if (!c) return;
    const pl = this.s.player;
    if (dist(pl, c.at) > 4.2) {
      // 불에서 떠나면 다 타 버린다
      this.scene.remove(c.mesh);
      this.cooking = null;
      sfx.deny();
      this.ui.toast('🔥 불에서 떠나 고기가 타 버렸다', 2);
      return;
    }
    c.t += dt;
    c.mesh.rotation.x += dt * 3;
    c.mesh.userData.meatM.color.lerp(new THREE.Color(0x6a3a1a), dt * 0.25);
    if (Math.random() < dt * 14) sfx.sizzle((c.at.x - pl.x) / 20);
    if (Math.random() < dt * 10) this.fx.emit(1, { x: c.at.x, z: c.at.z, y: 1.5, spread: 0.4, color: 0xd8d0c8, color2: 0x3a3430, speed: 0.3, up: 1.6, gravity: -0.6, drag: 0.4, life: 1.8, size: 0.7 });
    if (Math.random() < dt * 6) this.fx.emit(2, { x: c.at.x, z: c.at.z, y: 1.2, spread: 0.3, color: 0xffd060, speed: 1.6, up: 3, gravity: 6, life: 0.4, size: 0.18 });
    // 굽는 동안 냄새가 쌓인다
    const s = this.s;
    const per = this.p.smellPerCook * (c.kitchen ? this.p.kitchenSmell : 1) * (1 - 0.25 * (s.wide.clean || 0));
    this.addSmell(c.at.x, c.at.z, (per / c.T) * dt);
    if (c.t >= c.T) this.finishCook();
  }

  finishCook() {
    const c = this.cooking;
    const s = this.s;
    this.scene.remove(c.mesh);
    this.cooking = null;
    const rec = c.b ? recipeOf(c.a, c.b) : null;
    const dish = this.portion([c.a, c.b].filter(Boolean), false, rec);
    s.dishes.push(dish);
    this.m31.cooks++;
    if (c.b) this.m31.mixes++;
    sfx.cooked();
    this.fx.emit(14, { x: c.at.x, z: c.at.z, y: 1.3, color: 0xffd27a, speed: 2, up: 3, life: 0.6, size: 0.35 });
    this.ui.float(c.at.x, 2.2, c.at.z, `${dish.icon} ${dish.name}`, '#ffd27a');
    this.ev('cook', { srcs: dish.srcs, recipe: dish.recipe, kitchen: c.kitchen });
    if (rec && !s.recipes.includes(rec.id)) this.learnRecipe(rec.id, '직접 섞어 보고');
    // 냄새가 닿은 곳의 흩어진 동료는 돌아올 수 있다
    for (const st of s.strays) {
      if (st.returning) continue;
      const src = this.smellAt(st.x, st.z);
      if (src && Math.random() < this.p.strayReturn) {
        st.returning = true;
        this.sit('stray', null, `${st.comp.name}가 요리 냄새를 맡고 이쪽으로 온다`, { direct: true });
      }
    }
    this.ui.render();
  }

  learnRecipe(id, how) {
    const s = this.s;
    if (s.recipes.includes(id)) return;
    s.recipes.push(id);
    this.m31.found.push(id);
    const R = RECIPES.find((r) => r.id === id);
    sfx.discover();
    this.ui.banner(`레시피 발견 · ${R.name}`, `${how} 배웠다 — ${FOOD[R.a].icon}${FOOD[R.b].icon} ${R.text}`, '#ffd27a');
    this.ev('recipe', { id, how });
  }

  // ───────── 모닥불 · 잠 ─────────
  placeFire() {
    const s = this.s;
    const pl = s.player;
    if (this.nearFireSpot()) { this.ui.toast('이미 불 곁이다 — C 요리 · Z 잠', 1.4); return; }
    if (s.wood < this.p.fireWood) { sfx.deny(); this.ui.toast(`🪵 나무가 모자라다(${this.p.fireWood}) — E로 나무를 베자`, 1.8); return; }
    if (this.terrain.inWater(pl.x, pl.z)) return;
    s.wood -= this.p.fireWood;
    const P = this.player;
    const x = pl.x + P.dirX * 1.6;
    const z = pl.z + P.dirZ * 1.6;
    if (this.camfires.length >= 2) this.putOut(this.camfires[0], true);
    const mesh = campfireModel();
    mesh.position.set(x, this.terrain.height(x, z), z);
    this.scene.add(mesh);
    const light = this.firePool.find((l) => !this.camfires.some((f) => f.light === l));
    const f = { x, z, life: this.p.fireLife, mesh, light };
    this.camfires.push(f);
    sfx.ignite(0);
    sfx.camp();
    this.fx.emit(16, { x, z, y: 0.5, color: 0xffa040, speed: 2, up: 3, life: 0.6, size: 0.4 });
    this.ui.toast('🔥 모닥불을 피웠다 — C 요리 · Z 잠 · 냄새와 빛이 마물을 부른다', 2.4);
    this.ev('fire', {});
  }

  putOut(f, quiet = false) {
    this.scene.remove(f.mesh);
    if (f.light) { f.light.intensity = 0; f.light.position.y = -50; }
    this.camfires = this.camfires.filter((o) => o !== f);
    // 불을 끄면 그 자리 냄새가 빨리 옅어진다
    for (const s of this.smells) if (dist(s, f) < 4) s.amt *= 0.6;
    if (this.sleeping?.fire === f) this.wakeUp('모닥불이 꺼졌다');
    if (!quiet) { this.fx.emit(16, { x: f.x, z: f.z, y: 1, color: 0xcfd8e8, speed: 1.5, up: 2.5, life: 1.2, size: 0.7, drag: 0.6 }); sfx.chop(); }
  }

  trySleep() {
    const s = this.s;
    const at = this.nearFireSpot();
    if (!at) { sfx.deny(); this.ui.toast('모닥불이나 캠프 곁에서만 잘 수 있다(F로 불 피우기)', 2); return; }
    const pl = s.player;
    const threat = this.monsters.find((m) => dist(m, pl) < 14 && ['fight', 'warn', 'smell'].includes(m.state));
    if (threat) { sfx.deny(); this.ui.toast(`${threat.def.name}가 가까이 있어 잠들 수 없다`, 1.8); return; }
    this.sleeping = { night: s.phase !== 'day', fire: at.fire || null, camp: at.camp || null, t0: this.clock };
    this.m31.sleeps++;
    sfx.sleep();
    this.ui.sleep(true);
    this.ev('sleep', { phase: s.phase });
  }

  wakeUp(reason, from = null) {
    if (!this.sleeping) return;
    this.sleeping = null;
    this.ui.sleep(false);
    if (from) {
      this.m31.wakes++;
      sfx.wake();
      this.shake = Math.max(this.shake, 0.4);
      const pl = this.s.player;
      this.ui.wake(reason, Math.atan2(from.z - pl.z, from.x - pl.x));
    } else this.ui.toast(`☀ ${reason}`, 2);
    this.ev('wake', { reason });
  }

  checkWake() {
    const sl = this.sleeping;
    if (!sl) return;
    const s = this.s;
    if (sl.night && s.phase === 'day') { this.wakeUp('아침이 밝았다'); return; }
    if (!sl.night && s.phase !== 'day') { this.wakeUp('해가 진다'); return; }
    const pl = s.player;
    for (const m of this.monsters) {
      const d = dist(m, pl);
      if (d > this.p.wakeR) continue;
      const coming = m.state === 'smell' || m.state === 'fight' || m.state === 'warn' || (m.state === 'patrol' && d < 10);
      if (!coming) continue;
      const n = this.monsters.filter((o) => dist(o, m) < 8 && o.state === m.state).length;
      this.wakeUp(`${m.def.name}${n > 1 ? ` ${n}마리` : ''}가 ${m.state === 'smell' ? '냄새를 쫓아' : ''} 다가온다`, m);
      return;
    }
  }

  // ───────── 기술 ─────────
  useSkill(i) {
    const s = this.s;
    const b = s.belly[i];
    if (!b) return;
    if (!b.skill) { sfx.deny(); this.ui.toast(`${b.name}에는 기술이 없다`, 1.2); return; }
    if (b.cd > 0) { sfx.deny(); return; }
    const S = SKILL[b.skill];
    const lv = s.tameLv[b.fam] || 0;
    const pw = this.slotK(b) * (b.raw ? 1.15 : 1) * (1 + 0.35 * lv);
    b.cd = S.cd * (1 - 0.15 * (s.narrow.cdK || 0)) * (1 - 0.12 * lv);
    this.m31.skills++;
    const pl = s.player;
    const P = this.player;
    const ang = Math.atan2(P.dirZ, P.dirX);
    const col = new THREE.Color(b.css).getHex();
    if (b.skill === 'dash') { this.dashT = 3 * (0.7 + 0.3 * pw); sfx.dash(); this.fx.dust(pl.x, pl.z); this.fx.ring(pl.x, pl.z, col, 2, 0.4); }
    if (b.skill === 'charge') {
      this.chargeT = 0.38; this.chargeHit = new Set(); this.chargePw = pw;
      P.rollT = 0.38; this.p.rollSpeed = 24;
      sfx.charge(); this.shake = Math.max(this.shake, 0.3);
    }
    if (b.skill === 'bite') {
      sfx.bite();
      this.slashMesh.position.set(pl.x, 0.9, pl.z);
      this.slashMesh.rotation.z = -ang;
      this.slashMesh.material.opacity = 1;
      this.slashMesh.material.color.setHex(0xff6a5a);
      let hits = 0;
      for (const m of [...this.monsters]) {
        const dx = m.x - pl.x; const dz = m.z - pl.z; const d = Math.hypot(dx, dz);
        if (d > 3.6 + m.def.r) continue;
        let da = Math.atan2(dz, dx) - ang; da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(da) > 0.95) continue;
        const dmg = Math.round(48 * pw);
        this.fx.hit(m.x, m.z, 0xff4a3a, ang);
        this.ui.float(m.x, 2, m.z, dmg, '#ff8a7a');
        m.kx += (dx / (d || 1)) * 5; m.kz += (dz / (d || 1)) * 5;
        this.hurtMonster(m, dmg, true);
        hits++;
      }
      for (const d of [...this.deer]) if (dist(d, pl) < 3.6) this.hurtDeer(d, 48, 'player');
      if (hits) { this.stop = 0.08; this.shake = Math.max(this.shake, 0.4); }
    }
    if (b.skill === 'shell') { this.shellT = 2.5 * (0.7 + 0.3 * pw); sfx.shell(); this.fx.ring(pl.x, pl.z, 0xffd27a, 2.4, 0.5); }
    if (b.skill === 'spit') {
      sfx.spit();
      this.shoot(pl.x, pl.z, ang, { dmg: 16 * pw, poison: 5 * pw, color: 0x9ad04a, byMe: true, speed: 18, range: 15 });
    }
    if (b.skill === 'howl') {
      sfx.roar();
      this.fx.ring(pl.x, pl.z, 0xffa040, 12, 0.8);
      this.fx.ring(pl.x, pl.z, 0xffa040, 8, 0.6);
      this.shake = Math.max(this.shake, 0.5);
      for (const m of this.monsters) {
        if (dist(m, pl) > 12) continue;
        if (m.type === 'boss') { if (this.weakKnown(WEAK[2].need)) { m.stunT = 3; this.ui.float(m.x, 4, m.z, '붉은 심장이 움츠러든다', '#ff8a7a'); } continue; }
        m.fearT = 5 * pw; m.state = 'patrol';
      }
    }
    this.ui.skillFx?.(i);
  }

  shoot(x, z, ang, o) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(o.arrow ? 0.08 : 0.2, 8, 6), new THREE.MeshBasicMaterial({ color: o.color }));
    if (o.arrow) { mesh.scale.set(1, 1, 6); mesh.rotation.y = -ang + Math.PI / 2; }
    this.scene.add(mesh);
    this.shots.push({ x, z, vx: Math.cos(ang) * o.speed, vz: Math.sin(ang) * o.speed, life: o.range / o.speed, mesh, ...o });
  }

  updateShots(dt) {
    for (const sh of [...this.shots]) {
      sh.x += sh.vx * dt;
      sh.z += sh.vz * dt;
      sh.life -= dt;
      sh.mesh.position.set(sh.x, this.terrain.height(sh.x, sh.z) + 1.1, sh.z);
      if (!sh.arrow && Math.random() < dt * 30) this.fx.emit(1, { x: sh.x, z: sh.z, y: 1.1, color: sh.color, speed: 0.3, up: 0.3, gravity: 0, life: 0.35, size: 0.3 });
      const hit = this.monsters.find((m) => dist(m, sh) < m.def.r + 0.45);
      if (hit || sh.life <= 0) {
        if (hit) {
          this.fx.hit(hit.x, hit.z, sh.color);
          this.ui.float(hit.x, 2, hit.z, Math.round(sh.dmg), sh.arrow ? '#ffd8a0' : '#c8f080');
          if (sh.poison) { hit.poisonT = 5; hit.poisonDps = Math.max(hit.poisonDps || 0, sh.poison); }
          this.hurtMonster(hit, sh.dmg, sh.byMe);
        }
        this.scene.remove(sh.mesh);
        this.shots = this.shots.filter((o) => o !== sh);
      }
    }
  }

  // ───────── 길들이기 ─────────
  tameTarget() {
    const pl = this.s.player;
    let best = null;
    for (const m of this.monsters) {
      if (['alpha', 'ashlizard', 'boss'].includes(m.type) || !BEAST[m.type]) continue;
      const d = dist(m, pl);
      if (d < this.p.tameNear + m.def.r && (!best || d < best.d)) best = { o: m, kind: m.type, d };
    }
    for (const dd of this.deer) { const d = dist(dd, pl); if (d < this.p.tameNear && (!best || d < best.d)) best = { o: dd, kind: 'deer', d, deer: true }; }
    return best;
  }

  // 좋아하는 먹이: 'berry' · 'herb' 날 재료, 'C:deer' 구운 사슴, 'R:boarberry' 레시피 요리
  hasFav(kind) {
    const s = this.s;
    const f = FOOD[kind].favorite;
    if (!f) return null;
    if (!f.includes(':')) return s.ing[f] > 0 ? { raw: f } : null;
    const [t, v] = f.split(':');
    const i = s.dishes.findIndex((d) => (t === 'C' ? d.srcs.length === 1 && d.srcs[0] === v : d.recipe === v));
    return i >= 0 ? { dish: i } : null;
  }

  favName(kind) {
    const f = FOOD[kind].favorite;
    if (!f) return '';
    if (!f.includes(':')) return FOOD[f].name;
    const [t, v] = f.split(':');
    return t === 'C' ? `구운 ${FOOD[v].short}` : RECIPES.find((r) => r.id === v).name;
  }

  tryTame() {
    const s = this.s;
    const T = this.tameTarget();
    if (!T) { this.ui.toast('길들일 짐승이 곁에 없다 — 가까이 다가가 T', 1.4); return; }
    const kind = T.kind;
    const known = s.favKnown[kind];
    const has = this.hasFav(kind);
    if (known && !has) { sfx.deny(); this.ui.toast(`${this.beastName(kind)}는 ${this.favName(kind)}을 좋아한다 — 가진 게 없다`, 2); return; }
    if (!known) {
      // 무엇을 좋아할지 모른다: 가진 것 중 하나를 내밀어 본다
      const opts = [];
      const h = {};
      s.dishes.forEach((d, i) => { opts.push({ k: `d${i}`, label: `${d.icon} ${d.name}`, desc: '요리를 내밀어 본다', c: '#ffd27a' }); h[`d${i}`] = () => this.offerFood(T, { dish: i }); });
      for (const k of ['berry', 'herb']) if (s.ing[k] > 0) { opts.push({ k, label: `${FOOD[k].icon} ${FOOD[k].name}`, desc: '날것을 내밀어 본다', c: FOOD[k].css }); h[k] = () => this.offerFood(T, { raw: k }); }
      if (!opts.length) { sfx.deny(); this.ui.toast(`${this.beastName(kind)}에게 내밀 먹이가 없다 — 무엇을 좋아할까?`, 2); return; }
      opts.push({ k: 'no', label: '그만둔다', desc: '', c: '#aab3c6' });
      h.no = () => {};
      this.ui.choice({ eyebrow: `🤝 길들이기 · ${this.beastName(kind)}`, title: '무엇을 내밀까?', text: `${this.beastName(kind)}가 좋아하는 먹이를 주면 길들일 수 있다. 무엇을 좋아하는지는 아직 모른다${s.dislike[kind]?.length ? ` (싫어함: ${s.dislike[kind].join(', ')})` : ''}.`, color: '#7ad0c0', opts }, h);
      return;
    }
    this.offerFood(T, has);
  }

  beastName(kind) { return kind === 'deer' ? '사슴' : MON31[kind]?.name || kind; }

  offerFood(T, item) {
    const s = this.s;
    const kind = T.kind;
    const fav = this.hasFav(kind);
    const right = fav && ((item.raw && item.raw === fav.raw) || (item.dish != null && item.dish === fav.dish));
    // 먹이는 어쨌든 준다
    let name;
    if (item.dish != null) { name = s.dishes[item.dish].name; s.dishes.splice(item.dish, 1); } else { name = FOOD[item.raw].name; s.ing[item.raw]--; if (!s.ing[item.raw]) delete s.ing[item.raw]; }
    const o = T.o;
    if (!right) {
      (s.dislike[kind] ??= []).includes(name) || s.dislike[kind].push(name);
      this.ui.float(o.x, 2.2, o.z, '킁킁… 싫어한다', '#cfd3dc');
      sfx.deny();
      if (!T.deer) { o.state = 'warn'; o.tgt = s.player; o.stateT = 0; }
      this.ev('tameFail', { kind, name });
      this.ui.render();
      return;
    }
    s.favKnown[kind] = true;
    const calm = T.deer || ['rest', 'patrol', 'eat', 'smell'].includes(o.state) || o.hp < o.def.hp * 0.5;
    if (Math.random() > (calm ? this.p.tameChance : this.p.tameChanceHot)) {
      this.ui.float(o.x, 2.2, o.z, `${name}만 받아먹고 등을 돌렸다`, '#cfd3dc');
      if (!T.deer) { o.state = 'patrol'; o.stateT = 0; }
      this.ev('tameFail', { kind, name, fav: true });
      this.ui.render();
      return;
    }
    // 길들였다
    if (T.deer) { this.scene.remove(o.mesh); this.deer = this.deer.filter((d) => d !== o); } else this.removeMonster(o);
    const B = BEAST[kind];
    const c = {
      id: `t${this.clock.toFixed(1)}`, kind: 'beast', type: kind, role: 'beast', name: this.beastName(kind), icon: kind === 'deer' ? '🦌' : FOOD[kind].icon, css: FOOD[kind].css,
      hp: B.hp, maxHp: B.hp, x: o.x, z: o.z, down: false, belly: null, rel: 20, cd: 0, growT: 0,
    };
    s.tameLv[kind] = Math.min(this.p.tameLvMax, (s.tameLv[kind] || 0) + 1);
    this.m31.tames++;
    sfx.tame();
    this.fx.pillar(o.x, o.z, 0x7ad0c0, 14, 1.4);
    const sk = SKILL[FOOD[kind].skill];
    this.ui.banner(`🤝 ${c.name}를 길들였다`, `${sk.icon} ${sk.name} Lv${s.tameLv[kind]} — 같은 계열 기술이 세진다${B.ride ? ' · R로 탄다' : ''}`, '#7ad0c0');
    this.sit('tame', null, `${c.name}가 ${name}을 받아먹고 곁에 붙었다`, { direct: true });
    this.ev('tame', { kind });
    this.addComp(c);
  }

  // ───────── 동료 ─────────
  addComp(c) {
    const s = this.s;
    if (s.comps.length < this.p.slots) {
      c.x = c.x ?? s.player.x; c.z = c.z ?? s.player.z;
      s.comps.push(c);
      this.joinsTotal++;
      this.syncMeshes();
      this.ui.render();
      return;
    }
    // 둘이 넘으면 캠프에 맡긴다
    this.ui.swap31(s.comps, c, (id) => {
      const old = s.comps.find((o) => o.id === id);
      s.comps = s.comps.filter((o) => o.id !== id);
      if (old.riding) this.dismount();
      s.kept.push(old);
      s.comps.push(c);
      this.joinsTotal++;
      this.ui.toast(`${old.name}는 캠프에 남아 기다린다`, 2.2);
      this.syncMeshes();
      this.ui.render();
    }, () => { s.kept.push(c); this.ui.toast(`${c.name}는 캠프로 가서 기다린다`, 2.2); this.ui.render(); });
  }

  join(e, done, declined) {
    const n = this.npcs.find((o) => o.id === e.id);
    const S = n?.S || SURVIVORS[0];
    const c = {
      id: `c-${e.id}`, kind: 'person', role: S.role, name: n.name, icon: S.icon, css: S.css, npc: n.id,
      hp: 100, maxHp: 100, x: n.x, z: n.z, down: false, belly: null, rel: Math.round(n.rel.player), cd: 0,
    };
    done();
    this.ev('join', { who: n.name });
    sfx.join('courage');
    this.fx.ring(n.x, n.z, 0xffd27a, 4, 0.7);
    this.addComp(c);
    void declined;
  }

  syncMeshes() {
    const s = this.s;
    const all = [...s.comps, ...s.strays.map((x) => x.comp)];
    const ids = new Set(all.map((c) => c.id));
    for (const [id, m] of this.meshes.comps) if (!ids.has(id)) { this.scene.remove(m); this.meshes.comps.delete(id); }
    for (const c of all) {
      if (this.meshes.comps.has(c.id)) continue;
      let m;
      if (c.kind === 'person') m = personModel(c.role === 'hunter' ? 0x8a6a4a : 0x6a8a6a, 1.65, c.role === 'hunter' ? 0x4a3a2a : 0x3a5a4a);
      else m = { wolf: () => wolfModel(0x8a8f99), boar: () => boarModel(), lizard: () => lizardModel(), toad: () => toadModel(), deer: () => deerModel() }[c.type]();
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), new THREE.MeshBasicMaterial({ color: new THREE.Color(c.css) }));
      gem.position.y = c.kind === 'person' ? 2.3 : 2.0;
      m.add(gem);
      m.userData.gem = gem;
      m.position.set(c.x, 0, c.z);
      this.scene.add(m);
      this.meshes.comps.set(c.id, m);
    }
    this.flameColor = 0xff8a2a;
  }

  updateComps(dt) {
    const s = this.s;
    const pl = s.player;
    const live = s.comps.filter((c) => !c.down);
    s.comps.forEach((c, i) => {
      c.cd = Math.max(0, c.cd - dt);
      c.atkT = (c.atkT ?? 9) + dt;
      c.hitT = (c.hitT ?? 9) + dt;
      if (c.belly) { c.belly.amount -= dt / this.p.digestTime; if (c.belly.amount <= 0) c.belly = null; }
      const bp = c.belly ? c.belly.power : {};
      const bk = c.belly ? this.slotK(c.belly) : 0;
      if (c.kind === 'beast') {
        c.growT += dt;
        if (c.growT > this.p.tameGrowEvery && (s.tameLv[c.type] || 0) < this.p.tameLvMax) { c.growT = 0; s.tameLv[c.type] = (s.tameLv[c.type] || 0) + 1; this.ui.toast(`🤝 ${c.name}와 손발이 맞는다 — ${SKILL[FOOD[c.type].skill].name} Lv${s.tameLv[c.type]}`, 2.4); }
      }
      if (c.down) {
        c.downT = (c.downT || 0) + dt;
        if (c.downT > 25 && !this.monsters.some((m) => dist(m, c) < 10)) { c.down = false; c.downT = 0; c.hp = c.maxHp * 0.35; c.rel -= 5; }
        return;
      }
      if (c.hitT > 4) c.hp = Math.min(c.maxHp, c.hp + (1.2 + (bp.regen || 0) * bk) * dt);
      if (c.riding) { c.x = pl.x; c.z = pl.z; c.moving = !!this.plMoved; c.face = -Math.atan2(this.player.dirZ, this.player.dirX) + Math.PI / 2; return; }
      const atkMul = 1 + (bp.atk || 0) * bk;
      const B = c.kind === 'beast' ? BEAST[c.type] : null;
      const speed = (c.kind === 'person' ? 6.4 : B.speed) * (1 + (bp.spd || 0) * bk);
      const foe = this.monsters.reduce((best, m) => {
        const d = Math.min(dist(m, c), dist(m, pl) + 2);
        return d < (best?.d ?? Infinity) ? { m, d: dist(m, c) } : best;
      }, null);
      let tx; let tz; let reach = 0.4;
      const home = (i / Math.max(1, live.length)) * Math.PI * 2 + 1.2;
      const follow = () => { tx = pl.x + Math.cos(home + this.clock * 0.25) * 2.8; tz = pl.z + Math.sin(home + this.clock * 0.25) * 2.8; };
      if (c.role === 'healer') {
        // 약초꾼: 싸우지 않는다. 다친 이를 돌보고 마물은 피한다
        if (foe && foe.d < 5) { const a = Math.atan2(c.z - foe.m.z, c.x - foe.m.x); tx = c.x + Math.cos(a) * 4; tz = c.z + Math.sin(a) * 4; } else follow();
        const hurt = pl.hp < this.p.playerHp * 0.75 ? pl : live.find((o) => o !== c && o.hp < o.maxHp * 0.6);
        if (hurt && c.cd <= 0 && dist(hurt, c) < 7) {
          c.cd = 4;
          const amt = Math.round(10 * (1 + (bp.regen || 0) * bk * 0.5) * atkMul);
          if (hurt === pl) pl.hp = Math.min(this.p.playerHp, pl.hp + amt); else hurt.hp = Math.min(hurt.maxHp, hurt.hp + amt);
          this.fx.emit(10, { x: hurt.x, z: hurt.z, y: 0.5, color: 0x6fe08a, speed: 0.8, up: 3, gravity: -1, life: 1, size: 0.45 });
          this.ui.float(hurt.x, 2.4, hurt.z, `🌿+${amt}`, '#6fe08a');
          c.atkT = 0;
        }
      } else if (c.role === 'hunter' || B?.spit) {
        // 사냥꾼·두꺼비: 거리를 두고 쏜다
        if (foe && foe.d < 13) {
          const d = foe.d;
          if (d < 5) { const a = Math.atan2(c.z - foe.m.z, c.x - foe.m.x); tx = c.x + Math.cos(a) * 3; tz = c.z + Math.sin(a) * 3; } else if (d > 9) { tx = foe.m.x; tz = foe.m.z; reach = 8; } else { tx = c.x; tz = c.z; }
          if (c.cd <= 0 && d < 11) {
            c.cd = B ? B.cd : 1.3;
            c.atkT = 0;
            const a = Math.atan2(foe.m.z - c.z, foe.m.x - c.x);
            if (B) { sfx.spit(); this.shoot(c.x, c.z, a, { dmg: B.dmg * atkMul, poison: 3, color: 0x9ad04a, byMe: false, speed: 16, range: 12 }); } else { sfx.slash(); this.shoot(c.x, c.z, a, { dmg: 11 * atkMul, color: 0xffe0a0, byMe: false, speed: 26, range: 14, arrow: true }); }
          }
        } else follow();
      } else if (B?.fight && foe && foe.d < 9) {
        tx = foe.m.x; tz = foe.m.z; reach = B.range + foe.m.def.r * 0.5;
        if (dist(c, foe.m) <= reach + 0.2 && c.cd <= 0) {
          c.cd = B.cd;
          c.atkT = 0;
          this.fx.hit(foe.m.x, foe.m.z, new THREE.Color(c.css).getHex());
          this.hurtMonster(foe.m, B.dmg * atkMul, false);
        }
      } else follow();
      // 너무 멀어지면 따라붙는다
      if (dist(c, pl) > 34) { c.x = pl.x - 2; c.z = pl.z + 2; }
      const dx = tx - c.x; const dz = tz - c.z; const d = Math.hypot(dx, dz);
      c.moving = d > reach;
      if (d > reach) { const st = Math.min(d - reach, speed * dt); c.x += (dx / d) * st; c.z += (dz / d) * st; c.face = Math.atan2(dx, dz); }
    });
    // 흩어진 동료: 제자리에서 서성이다가, 냄새를 맡으면 불 쪽으로 온다
    for (const st of [...s.strays]) {
      const c = st.comp;
      let tx = st.x + Math.cos(this.clock * 0.2 + st.x) * 2;
      let tz = st.z + Math.sin(this.clock * 0.2 + st.z) * 2;
      let sp = 1.6;
      if (st.returning) { tx = pl.x; tz = pl.z; sp = 6; if (dist(c, pl) < 3) { this.strayBack(st); continue; } }
      const dx = tx - c.x; const dz = tz - c.z; const d = Math.hypot(dx, dz);
      c.moving = d > 0.4;
      if (d > 0.4) { const k = Math.min(d, sp * dt); c.x += (dx / d) * k; c.z += (dz / d) * k; c.face = Math.atan2(dx, dz); }
      const m = this.meshes.comps.get(c.id);
      if (m) { m.position.set(c.x, 0, c.z); m.rotation.y = c.face ?? 0; m.rotation.z = 0; }
    }
  }

  strayBack(st) {
    const s = this.s;
    s.strays = s.strays.filter((o) => o !== st);
    const c = st.comp;
    c.hp = c.maxHp;
    sfx.join('courage');
    this.fx.ring(c.x, c.z, 0xffb347, 3, 0.6);
    this.ui.toast(`🏕 ${c.name}가 돌아왔다`, 2.2);
    this.ev('strayBack', { who: c.name });
    if (s.comps.length < this.p.slots) s.comps.push(c); else s.kept.push(c);
    this.syncMeshes();
    this.ui.render();
  }

  hurtComp(c, dmg) {
    if (c.down) return;
    const bp = c.belly ? c.belly.power : {};
    dmg *= Math.max(0.3, 1 - (bp.def || 0) * (c.belly ? this.slotK(c.belly) : 0));
    c.hp -= dmg;
    c.hitT = 0;
    this.fx.hit(c.x, c.z, 0xff6a6a);
    if (c.hp > 0) return;
    c.hp = 0;
    c.down = true;
    c.downT = 0;
    if (c.riding) this.dismount();
    this.ui.toast(`${c.name}가 쓰러졌다 — E로 일으키자`, 2);
  }

  toggleRide() {
    const s = this.s;
    if (this.riding) { this.dismount(); return; }
    const b = s.comps.find((c) => c.type === 'boar' && !c.down && dist(c, s.player) < 4);
    if (!b) { this.ui.toast(s.comps.some((c) => c.type === 'boar') ? '멧돼지 곁에서 R' : '탈 것이 없다 — 멧돼지를 길들이면 탈 수 있다', 1.6); return; }
    b.riding = true;
    this.riding = b;
    sfx.charge();
    this.ui.toast('🐗 멧돼지에 올라탔다 — 빠르지만 벨 수 없다(R 내리기)', 2);
  }

  dismount() {
    if (!this.riding) return;
    this.riding.riding = false;
    this.riding = null;
  }

  // ───────── 캠프 ─────────
  useCamp(c) {
    const s = this.s;
    if (!c.active) {
      c.active = true;
      s.campAt = c.id;
      sfx.camp();
      this.fx.pillar(c.x, c.z, 0xffb347, 16, 1.6);
      c.fire?.userData.flames.forEach((f) => { f.visible = true; });
      this.ui.banner(`${c.icon} ${c.name} · 캠프`, '불을 붙였다 — 죽으면 여기서 깨어난다 · 부엌 · 맡기기 · 좁은 강화', '#ffb347');
      this.ev('camp', { id: c.id });
      return;
    }
    s.campAt = c.id;
    this.ui.campPanel(c);
  }

  stash(k, n) {
    const s = this.s;
    if (n > 0) { if (!(s.ing[k] >= n)) return; s.ing[k] -= n; if (!s.ing[k]) delete s.ing[k]; s.stash[k] = (s.stash[k] || 0) + n; } else {
      const m = -n;
      if (!(s.stash[k] >= m)) return;
      if (this.bagCount() + m > this.bagCap()) { sfx.deny(); this.ui.toast('짐이 가득하다', 1.2); return; }
      s.stash[k] -= m; if (!s.stash[k]) delete s.stash[k]; s.ing[k] = (s.ing[k] || 0) + m;
    }
    sfx.wood();
  }

  buyUp(list, id) {
    const s = this.s;
    const U = list.find((u) => u.id === id);
    const key = list === WIDE ? 'wide' : 'narrow';
    const lv = s[key][id] || 0;
    const cost = U.cost + lv * Math.ceil(U.cost / 2);
    if (lv >= U.max || s.ess < cost) { sfx.deny(); return false; }
    s.ess -= cost;
    s[key][id] = lv + 1;
    if (id === 'belly') s.bellyN = Math.min(this.p.bellyMax, s.bellyN + 1);
    this.m31.upgrades.push(`${key === 'wide' ? '넓' : '좁'}:${id}`);
    sfx.upgrade();
    this.ev('upgrade', { key, id, lv: lv + 1 });
    return true;
  }

  upCost(list, id) {
    const U = list.find((u) => u.id === id);
    const lv = this.s[list === WIDE ? 'wide' : 'narrow'][id] || 0;
    return { lv, cost: U.cost + lv * Math.ceil(U.cost / 2), max: U.max };
  }

  // ───────── 단서 · 지역 ─────────
  gainClue(id) {
    const s = this.s;
    if (s.clues.includes(id)) return;
    s.clues.push(id);
    const C = CLUES[id];
    sfx.clue();
    this.gainEss(10, s.player.x, s.player.z);
    this.ui.clue(C);
    this.sit('clue', null, `${C.icon} ${C.title} — ${C.text}`, { direct: true });
    this.ev('clue', { id });
    for (const gid of ['A', 'B']) {
      const G = this.gates[gid];
      const have = s.clues.filter((x) => CLUES[x].set === gid).length;
      if (!G.open && have >= this.p.gateNeed) this.openGate(gid);
    }
    this.ui.render();
  }

  openGate(id) {
    const G = this.gates[id];
    G.open = true;
    const Z = id === 'A' ? ZONES.z2 : ZONES.z3;
    sfx.build('purify');
    this.fx.ring(this.s.player.x, this.s.player.z, 0xb59cf0, 16, 1.2);
    setTimeout(() => this.ui.banner(`길이 열렸다 · ${Z.icon} ${Z.name}`, id === 'B' ? '단서가 일부만 모여도 들어갈 수 있다 — 더 모을수록 보스를 더 안다' : `${Z.note} — 잿빛 장막이 걷힌다`, '#d8c8ff'), 1400);
    this.ev('gate', { id });
  }

  zoneLocked(x, z) {
    const T = this.terrain;
    const rg = T.region(x, z);
    if (rg === 'rocks' && !this.gates.A.open) return 'A';
    if (!this.gates.B.open && (rg === 'marsh' || (T.crossingAt(x, z) && T.riverD(x, z) < this.p.riverW / 2 + 0.6))) return 'B';
    return null;
  }

  // ───────── 보스 · 결말 ─────────
  bossDown(m) {
    sfx.win();
    this.ui.boss(false);
    this.fx.pillar(m.x, m.z, 0xd8b0ff, 40, 3);
    this.shake = 1;
    const mesh = this.trophyMesh({ color: 0xff3a2a });
    mesh.position.set(m.x, this.terrain.height(m.x, m.z), m.z);
    this.scene.add(mesh);
    this.trophies.push({ x: m.x, z: m.z, src: 'boss', mesh });
    this.ui.banner('잿빛 포식자가 쓰러졌다', '그 심장 앞에 선다 — E', '#ff8a7a');
    this.ev('bossDown', { clues: this.s.clues.length });
  }

  ending() {
    const s = this.s;
    const all = s.clues.length >= CLUE_IDS.length;
    const comps = s.comps.map((c) => c.name);
    const tail = comps.length ? ` 곁에는 ${comps.join('·')}가 있었다.` : ' 곁에는 아무도 없었다.';
    const opts = [
      { k: 'eat', label: '🍖 심장을 먹는다', desc: '재앙의 힘을 내 배에 담는다', c: '#ff8a7a' },
      { k: 'burn', label: '🔥 태워 보낸다', desc: '재앙을 불로 돌려보낸다', c: '#ffd27a' },
    ];
    if (all) opts.push({ k: 'heart', label: '❤ 붉은 심장을 꺼내 묻는다', desc: '단서를 모두 모은 이만 아는 결말', c: '#d8b0ff' });
    const end = (k, title, text) => () => { this.m31.ending = k; this.ev('ending', { k }); this.ui.endingCard(title, text + tail, () => this.finish('done')); };
    this.ui.choice({ eyebrow: '결말', title: '재앙의 심장', text: '아직 따뜻하다. 잿빛 맥이 뛴다.', color: '#ff8a7a', opts }, {
      eat: end('eat', '재앙을 삼킨 전사', '심장을 삼키자 배 속에서 재가 끓었다. 세상의 마물이 그를 보고 고개를 숙였다 — 이제 그가 가장 굶주린 짐승이다.'),
      burn: end('burn', '불을 지핀 전사', '모닥불에 심장을 올리자 잿빛 연기가 하늘로 올라 흩어졌다. 다음 날 아침, 들판에 처음으로 새가 울었다.'),
      heart: end('heart', '붉은 심장', '재를 걷어 내자 붉은 심장은 늑대왕의 것이었다. 잿더미가 된 마을 터에 묻자 그 자리에서 새싹이 돋았다. 재앙은 먹힌 짐승들의 슬픔이었다.'),
    });
  }

  finish(result) {
    if (this.over) return;
    if (result === 'done' && this.m31.ending) {
      // 도감·레시피는 다음 게임으로 이어진다
      try { localStorage.setItem(BOOK_KEY, JSON.stringify(this.s.recipes)); } catch { /* 저장 불가 */ }
    }
    super.finish(result);
  }

  // ───────── 죽음과 넓은 강화 ─────────
  down(why) {
    if (this.over || this.paused) return;
    this.ev('down', { why });
    this.shake = 0.8;
    this.paused = true;
    this.sleeping = null;
    this.ui.sleep(false);
    this.m31.deaths++;
    sfx.death();
    const s = this.s;
    const lost = { belly: s.belly.length, ing: Object.values(s.ing).reduce((a, b) => a + b, 0), dishes: s.dishes.length, comps: s.comps.map((c) => c.name) };
    this.ui.death31(why, lost);
  }

  respawn() {
    const s = this.s;
    const at = { x: s.player.x, z: s.player.z };
    s.belly = [];
    s.sick = null;
    s.ing = {};
    s.dishes = [];
    if (this.cooking) { this.scene.remove(this.cooking.mesh); this.cooking = null; }
    if (s.wide.pack) { s.dishes.push(this.portion(['deer'], false, null), this.portion(['deer'], false, null)); }
    this.dismount();
    // 동료는 흩어진다
    for (const c of s.comps) {
      c.down = false; c.hp = c.maxHp; c.belly = null;
      let x = at.x; let z = at.z;
      for (let k = 0; k < 40; k++) {
        const a = Math.random() * Math.PI * 2;
        const d = 14 + Math.random() * 18;
        x = clamp(at.x + Math.cos(a) * d, -this.p.mapHalf + 6, this.p.mapHalf - 6);
        z = clamp(at.z + Math.sin(a) * d, -this.p.mapHalf + 6, this.p.mapHalf - 6);
        if (!this.terrain.inWater(x, z) && !this.zoneLocked(x, z)) break;
      }
      c.x = x; c.z = z;
      s.strays.push({ comp: c, x, z, returning: false });
    }
    s.comps = [];
    // 그동안 시간이 흘러 마물이 퍼진다
    this.spread += this.p.deathSpread;
    for (const sm of this.smells) this.scene.remove(sm.mesh);
    this.smells = [];
    for (const f of [...this.camfires]) this.putOut(f, true);
    for (const m of [...this.monsters]) {
      if (m.type === 'toad') { this.removeMonster(m); continue; }
      if (m.role === 'boss') { m.hp = m.def.hp; m.called = false; m.roared = false; }
      const L = m.lair || m.home;
      if (L) { m.x = L.x + (Math.random() - 0.5) * 3; m.z = L.z + (Math.random() - 0.5) * 3; }
      m.state = 'rest'; m.stateT = 0; m.tgt = null; m.fearT = 0; m.poisonT = 0;
    }
    this.ui.boss(false);
    for (const b of this.bushes) { b.n = this.p.berryMax; b.berries.forEach((be) => { be.visible = true; }); }
    this.startDay(s.day + 1);
    const born = this.breed(3);
    const camp = this.camps.find((c) => c.id === s.campAt) || this.camps[0];
    s.player.x = camp.x;
    s.player.z = camp.z + 3;
    this.p.playerHp = this.maxHp();
    s.player.hp = this.p.playerHp;
    this.player.rollT = 0;
    this.paused = false;
    this.fx.ring(s.player.x, s.player.z, 0xb59cf0, 14, 1.2);
    sfx.rewind(1);
    this.ui.rewindFx();
    this.syncMeshes();
    this.ui.render();
    this.ui.toast(`${s.day}일 새벽 · ${camp.name}에서 깨어났다 — 그동안 마물이 퍼졌다${born.length ? `(${born.join(' ')})` : ''}${s.strays.length ? ' · 흩어진 동료는 요리 냄새로 부르자' : ''}`, 4.5);
    this.ev('respawn', { camp: camp.id, day: s.day });
  }

  // ───────── 생존자와 말 ─────────
  talk(n) {
    const s = this.s;
    const S = n.S;
    if (!n.known) { n.known = true; this.relTo(n, 'player', 3); this.how(n, 'talk', HOW.talk, '알게 됨'); }
    if (!n.met) this.meet(n);
    const opts = [];
    const h = {};
    const close = () => this.ui.render();
    if (n.offer) {
      const of = n.offer;
      for (const o of of.opts) {
        const lack = (o.need === 'food' && !s.dishes.length) || (o.need === 'wood3' && s.wood < 3);
        opts.push({ k: `of_${o.k}`, label: o.need === 'food' ? '🍲 요리를 나눠 준다' : o.label, desc: lack ? `${o.desc} (모자람)` : o.desc, c: o.c, disabled: lack });
        h[`of_${o.k}`] = () => { n.offer = null; this.answer(n, of.kind, o.k); close(); };
      }
    }
    // 음식 주기: 요리를 고른다
    opts.push({ k: 'feed', label: '🍲 음식을 준다', desc: s.dishes.length ? `요리 ${s.dishes.length}개 중 고른다 · ${n.flags.fed ? '관계가 좋아진다' : '처음이면 요리법을 알려 줄지도'}` : '줄 요리가 없다(불 곁에서 C로 굽자)', c: '#ffd27a', disabled: !s.dishes.length });
    h.feed = () => {
      const o2 = s.dishes.map((d, i) => ({ k: `d${i}`, label: `${d.icon} ${d.name}`, desc: d.raw ? '날것' : '', c: d.css }));
      const h2 = {};
      s.dishes.forEach((d, i) => { h2[`d${i}`] = () => this.giveDish(n, i); });
      o2.push({ k: 'no', label: '그만둔다', desc: '', c: '#aab3c6' });
      h2.no = close;
      this.ui.choice({ eyebrow: `🍲 ${n.name}에게`, title: '무엇을 줄까?', text: '', color: '#ffd27a', opts: o2 }, h2);
    };
    const storyOk = n.rel.player >= 20;
    if (!s.clues.includes(S.clue)) {
      opts.push({ k: 'story', label: '💬 사정을 듣는다', desc: storyOk ? '마음을 열었다 — 겪은 일을 들려준다(단서)' : `아직 마음을 열지 않았다 (관계 ${Math.round(n.rel.player)}/20 · 음식을 주거나 도와주자)`, c: '#c8a8ff', disabled: !storyOk });
      h.story = () => { this.ui.toast(`${n.name}: ${S.lines.story}`, 2.5); this.gainClue(S.clue); this.relTo(n, 'player', 4); close(); };
    }
    const canJoin = n.rel.player >= 30 || (n.flags.goalDone && n.rel.player >= 10) || (n.goal === 'revenge' && n.flags.avenged === 'player');
    opts.push({ k: 'join', label: '◆ 동료로 들인다', desc: canJoin ? `받아들일 것 같다 · ${S.role === 'hunter' ? '활로 싸운다' : '싸우지 않고 다친 이를 돌본다'}` : `아직 믿지 않는다 (관계 ${Math.round(n.rel.player)}/30)`, c: S.css });
    h.join = () => {
      if (!canJoin) { this.relTo(n, 'player', -2); this.ui.toast(`${n.name}: ${LINES[n.persona].no}`, 2.2); sfx.deny(); close(); return; }
      this.joinNpc(n, HOW.join);
    };
    opts.push({ k: 'bye', label: '그만 간다', desc: '', c: '#aab3c6' });
    h.bye = close;
    const relW = n.rel.player > 30 ? '나를 믿는다' : n.rel.player > 5 ? '호의가 있다' : n.rel.player < -30 ? '나를 미워한다' : n.rel.player < -5 ? '경계한다' : '아직 낯설다';
    const line = n.offer ? n.offer.text : n.needs.hunger > this.p.starveAt ? '"배가… 너무 고파."' : S.lines.hi;
    this.ui.talk29(n, {
      eyebrow: `${n.trait.name} ${n.name} · ${n.job.name}`,
      goal: `${S.icon} ${n.name}${n.flags.goalDone ? ' ✨' : ''}`,
      rel: n.rel.player, relW, line, opts,
    }, h);
  }

  giveDish(n, i) {
    const s = this.s;
    const d = s.dishes[i];
    if (!d) return;
    s.dishes.splice(i, 1);
    n.inv.food += 2;
    n.needs.hunger = Math.max(0, n.needs.hunger - 60);
    const first = !n.flags.fed;
    n.flags.fed = true;
    this.relTo(n, 'player', first ? 20 : 12);
    this.m31.gifts++;
    this.how(n, 'gift', HOW.give, `${d.name} 줌`);
    sfx.chomp();
    this.fx.ring(n.x, n.z, 0xffd27a, 2, 0.4);
    this.say(n, n.S.lines.food.replace(/^"|"$/g, ''), {}, 4);
    if (first) {
      // 답례: 요리법과 짐승이 좋아하는 먹이
      for (const k of n.S.fav) s.favKnown[k] = true;
      if (!s.recipes.includes(n.S.recipe)) this.learnRecipe(n.S.recipe, `${n.name}에게서`);
      this.ui.toast(`${n.name}가 ${n.S.fav.map((k) => this.beastName(k)).join('·')}가 좋아하는 먹이를 알려 주었다(T로 길들이기)`, 3.5);
    }
    this.ui.render();
  }

  answer(n, kind, k) {
    const s = this.s;
    if (kind === 'starving' && k === 'give') {
      if (s.dishes.length) this.giveDish(n, 0);
      return;
    }
    super.answer(n, kind, k);
  }

  openChest(c, by) {
    if (by !== 'player' || c.open) return;
    c.open = true;
    c.lid.rotation.x = -1.9;
    const s = this.s;
    this.gainEss(c.gold * 3, c.x, c.z);
    sfx.gem('courage');
    // 낡은 쪽지: 아직 모르는 레시피 하나
    const unknown = RECIPES.filter((r) => !s.recipes.includes(r.id));
    if (unknown.length && Math.random() < 0.55) {
      const R = unknown.find((r) => r.kitchen) || pick(Math.random, unknown);
      this.learnRecipe(R.id, '낡은 상자 속 쪽지에서');
    } else if (this.bagCount() < this.bagCap()) { s.ing.herb = (s.ing.herb || 0) + 1; this.ui.float(c.x, 1.8, c.z, '🌿+1', '#b59cf0'); }
    this.ui.render();
  }

  // ───────── 상호작용 ─────────
  nearest() {
    const s = this.s;
    const pl = s.player;
    const c = [];
    for (const cp of this.camps) { const d = dist(cp, pl); if (d < 3.6) c.push({ kind: 'camp', o: cp, d }); }
    for (const t of this.trophies) { const d = dist(t, pl); if (d < 2.4) c.push({ kind: 'trophy', o: t, d }); }
    const night = s.phase !== 'day';
    for (const q of this.cluePts) {
      if (s.clues.includes(q.id) || (q.night && !night)) continue;
      if (this.zoneLocked(q.x, q.z)) continue;
      const d = dist(q, pl);
      if (d < q.r) c.push({ kind: 'clue', o: q, d });
    }
    for (const cp of s.comps) if (cp.down) { const d = dist(cp, pl); if (d < 2.6) c.push({ kind: 'downComp', o: cp, d }); }
    for (const f of this.camfires) { const d = dist(f, pl); if (d < 2.4) c.push({ kind: 'myfire', o: f, d: d + 1 }); }
    if (c.length) return c.sort((a, b) => a.d - b.d)[0];
    return super.nearest();
  }

  interact() {
    if (this.sleeping) { this.wakeUp('스스로 깼다'); return; }
    const n = this.nearest();
    if (!n) return;
    const s = this.s;
    const o = n.o;
    switch (n.kind) {
      case 'camp': this.useCamp(o); return;
      case 'trophy': {
        if (o.src === 'boss') { this.ending(); return; }
        if (!this.addIng(o.src)) return;
        this.scene.remove(o.mesh);
        this.trophies = this.trophies.filter((t) => t !== o);
        sfx.gem('courage');
        this.ui.float(o.x, 1.8, o.z, `${FOOD[o.src].icon} ${FOOD[o.src].name}`, FOOD[o.src].css);
        this.ui.render();
        return;
      }
      case 'clue': this.gainClue(o.id); return;
      case 'downComp': {
        if (this.player.chopCd > 0) return;
        this.player.chopCd = 0.35;
        o.lift = (o.lift || 0) + 1;
        this.ui.float(o.x, 2, o.z, `${o.lift}/3`, '#6fe08a');
        sfx.chop();
        if (o.lift >= 3) { o.lift = 0; o.down = false; o.hp = o.maxHp * 0.5; this.fx.ring(o.x, o.z, 0x6fe08a, 3, 0.6); sfx.purify(); }
        return;
      }
      case 'myfire': this.putOut(o); this.ui.toast('불을 껐다 — 냄새가 빨리 옅어진다', 1.6); return;
      case 'bush': {
        if (!this.addIng('berry')) return;
        o.n--;
        o.berries.forEach((be, k) => { be.visible = k < o.n; });
        sfx.wood();
        this.ui.float(o.x, 1.6, o.z, '🫐+1', '#e06aa0');
        this.ui.render();
        return;
      }
      case 'herb': {
        if (!this.addIng('herb')) return;
        o.ok = false; o.t = 0; o.mesh.visible = false;
        this.fx.purify(o.x, o.z);
        sfx.purify();
        this.ui.float(o.x, 1.4, o.z, '🌿+1', '#b59cf0');
        this.ui.render();
        return;
      }
      case 'carcass': {
        const src = o.src || 'deer';
        if (!this.addIng(src)) return;
        o.meat -= 1;
        sfx.wood();
        this.fx.emit(6, { x: o.x, z: o.z, y: 0.5, color: 0xaa3030, speed: 2, up: 2, life: 0.4, size: 0.3 });
        this.ui.float(o.x, 1.4, o.z, `${FOOD[src].icon}+1`, FOOD[src].css);
        this.ui.render();
        return;
      }
      case 'chest': this.openChest(o, 'player'); return;
      case 'downNpc': {
        if (s.ing.herb > 0) { s.ing.herb--; if (!s.ing.herb) delete s.ing.herb; this.reviveNpc(o, 'player'); this.ui.render(); return; }
        break;
      }
      default: break;
    }
    super.interact();
  }

  onKeyExtra(k) {
    const s = this.s;
    if (k === 'n') return true; // 낮 건너뛰기 대신 잠(Z)
    if (this.sleeping) { if (k === 'z' || k === 'e' || k === 'escape') { this.wakeUp('스스로 깼다'); return true; } return true; }
    if (k === 'q') { this.ui.eatPanel(); return true; }
    if (k === 'c') {
      if (this.cooking) { this.ui.toast('굽는 중이다', 1); return true; }
      const at = this.nearFireSpot();
      if (!at) { sfx.deny(); this.ui.toast('불 곁에서만 요리할 수 있다 — F로 모닥불을 피우자(🪵2)', 2); return true; }
      this.ui.cookPanel(!!at.camp);
      return true;
    }
    if (k === 'f') { this.placeFire(); return true; }
    if (k === 'z') { this.trySleep(); return true; }
    if (k === 't') { this.tryTame(); return true; }
    if (k === 'r') { this.toggleRide(); return true; }
    if (k === 'tab') { this.ui.journal(); return true; }
    const i = '123456'.indexOf(k);
    if (i >= 0) { if (i < s.belly.length) this.useSkill(i); return true; }
    return false;
  }

  slash() {
    if (this.riding || this.sleeping) return;
    this.inSlash = true;
    this.slashMesh.material.color.setHex(0xffffff);
    super.slash();
    this.inSlash = false;
  }

  hurtPlayer(dmg) {
    if (this.over || this.paused) return;
    if (this.shellT > 0) { this.fx.ring(this.s.player.x, this.s.player.z, 0xffd27a, 1.6, 0.3); sfx.shell(); return; }
    if (this.sleeping) this.wakeUp('공격을 받았다', this.monsters.slice().sort((a, b) => dist(a, this.s.player) - dist(b, this.s.player))[0] || this.s.player);
    const st = this.stats || { def: 0 };
    super.hurtPlayer(dmg * Math.max(0.3, 1 - st.def));
  }

  inLight(x, z) {
    return this.camps.some((c) => c.active && Math.hypot(c.x - x, c.z - z) < 6) || this.camfires.some((f) => Math.hypot(f.x - x, f.z - z) < 4.5);
  }

  // ───────── 갱신 ─────────
  update(dt) {
    if (this.sleeping && !this.paused && !this.over && this.s) {
      this.subStep = true;
      for (let i = 0; i < this.p.sleepSpeed && this.sleeping && !this.paused && !this.over; i++) {
        this.step(dt);
        this.checkWake();
      }
      this.subStep = false;
      this.ui.frame();
      return;
    }
    this.step(dt);
  }

  step(dt) {
    const live = !this.paused && this.stop <= 0 && this.s && !this.over;
    const s = this.s;
    let px; let pz;
    if (live) {
      px = s.player.x; pz = s.player.z;
      // 힘을 수치에 옮긴다(이동·베기·최대 체력)
      const st = (this.stats = this.calcStats());
      this.p.playerHp = this.maxHp();
      let sp = P31.playerSpeed * (1 + st.spd);
      if (s.sick?.kind === 'slow') sp *= this.p.sickSlow;
      if (this.dashT > 0) sp *= 1.8;
      if (this.riding) sp *= 1.55;
      if (this.cooking) sp *= 0.5;
      this.p.playerSpeed = sp;
      this.p.slashDmg = Math.round(P31.slashDmg * (1 + st.atk));
    }
    super.update(dt);
    if (!live || this.paused || this.over) return;
    const pl = s.player;
    this.plMoved = Math.hypot(pl.x - px, pl.z - pz) > 0.001;
    // 잠긴 지역에는 들어가지 못한다
    const lk = this.zoneLocked(pl.x, pl.z);
    if (lk) {
      pl.x = px; pl.z = pz;
      if (this.zoneLocked(pl.x, pl.z)) { pl.x = 0; pl.z = 3; }
      if (this.clock - (this.lockT || -9) > 3) { this.lockT = this.clock; sfx.deny(); const have = s.clues.filter((x) => CLUES[x].set === lk).length; this.ui.toast(`🔒 잿빛 장막이 길을 막는다 — 갈래 ${lk} 단서 ${have}/${this.p.gateNeed}`, 2.2); }
    }
    const zn = Number(zoneOf(this.terrain.region(pl.x, pl.z)).slice(1));
    if (zn > this.m31.maxZone) { this.m31.maxZone = zn; this.ev('zone', { zone: zn }); }
    // 배: 소화 · 탈 · 회복
    const st = this.stats;
    const slow = 1 + 0.25 * (s.wide.slowdig || 0);
    for (const b of [...s.belly]) {
      b.amount -= dt / (this.p.digestTime * slow * (1 + (b.slow || 0)));
      b.cd = Math.max(0, b.cd - dt);
      if (b.amount <= 0) { s.belly = s.belly.filter((x) => x !== b); this.ui.toast(`소화됐다 · ${b.icon} ${b.name}의 힘이 사라졌다`, 1.8); this.ev('digest', { name: b.name }); this.ui.render(); }
    }
    if (s.sick) {
      s.sick.t -= dt;
      if (s.sick.kind === 'poison') pl.hp = Math.max(1, pl.hp - this.p.sickPoison * dt);
      if (Math.random() < dt * 6) this.fx.emit(1, { x: pl.x, z: pl.z, y: 1.6, spread: 0.6, color: 0x8ad04a, speed: 0.3, up: 1, gravity: -0.5, life: 0.8, size: 0.3 });
      if (s.sick.t <= 0) { s.sick = null; this.ui.toast('속이 가라앉았다', 1.2); }
    }
    if (st.regen > 0 && this.player.hitT > 1.5) pl.hp = Math.min(this.p.playerHp, pl.hp + st.regen * dt);
    this.dashT = Math.max(0, (this.dashT || 0) - dt);
    this.shellT = Math.max(0, (this.shellT || 0) - dt);
    if (this.chargeT > 0) {
      this.chargeT -= dt;
      for (const m of [...this.monsters]) {
        if (this.chargeHit.has(m) || dist(m, pl) > 1.8 + m.def.r) continue;
        this.chargeHit.add(m);
        const a = Math.atan2(m.z - pl.z, m.x - pl.x);
        m.kx += Math.cos(a) * 7; m.kz += Math.sin(a) * 7;
        const dmg = Math.round(35 * this.chargePw);
        this.fx.hit(m.x, m.z, 0xd8a870, a);
        this.ui.float(m.x, 2, m.z, dmg, '#ffd0a0');
        this.hurtMonster(m, dmg, true);
        this.shake = Math.max(this.shake, 0.35);
      }
      if (this.chargeT <= 0) this.p.rollSpeed = P31.rollSpeed;
    }
    // 마물에 묻은 독
    for (const m of [...this.monsters]) {
      if (!(m.poisonT > 0)) continue;
      m.poisonT -= dt;
      this.hurtMonster(m, m.poisonDps * dt * (m.type === 'boss' && this.weakKnown(WEAK[0].need) ? 3 : 1), true);
      if (Math.random() < dt * 5) this.fx.emit(1, { x: m.x, z: m.z, y: 1.2, spread: 0.6, color: 0x8ad04a, speed: 0.3, up: 1.2, gravity: -0.4, life: 0.7, size: 0.35 });
    }
    // 두꺼비: 비 오는 밤에만 웅덩이에서 나온다
    const toadL = this.lairs.find((L) => L.kind === 'toad');
    if (toadL) {
      toadL.members = (toadL.members || []).filter((m) => this.monsters.includes(m));
      const wetNight = s.phase !== 'day' && this.wx.rain > 0.35;
      this.toadT = (this.toadT || 0) - dt;
      if (wetNight && this.toadT <= 0 && toadL.members.length < this.lairCap(toadL)) {
        this.toadT = 5;
        const m = this.spawnResident(toadL);
        m.state = 'patrol';
        if (dist(toadL, pl) < 40 && !this.toadHeard) { this.toadHeard = true; this.sit('smell', null, '🐸 빗속에서 두꺼비 우는 소리가 난다 — 강가 웅덩이', { direct: true }); }
      }
      if (!wetNight && this.wx.rain < 0.15) for (const m of [...toadL.members]) if (m.state !== 'fight' && dist(m, pl) > 18) this.removeMonster(m);
    }
    // 모닥불: 시간이 지나면 꺼지고, 큰비에 꺼지기도 한다
    for (const f of [...this.camfires]) {
      f.life -= dt;
      if (f.life <= 0 || (this.wx.rain > 0.5 && Math.random() < dt * this.p.fireRainOut * this.wx.rain)) { this.putOut(f); if (dist(f, pl) < 30) this.ui.toast(f.life <= 0 ? '🔥 모닥불이 다 타서 꺼졌다' : '🌧 비에 모닥불이 꺼졌다', 2); }
      else if (Math.random() < dt * 5) this.fx.ember(f.x, f.z, 0xff8a2a);
    }
    for (const c of this.camps) if (c.active && c.id !== 'cave' && Math.random() < dt * 5) this.fx.ember(c.x, c.z, 0xff8a2a);
    this.updateCook(dt);
    this.updateSmells(dt);
    this.updateShots(dt);
    // 보스 지역에 다가가면 보스 표시
    if (this.bossM && this.monsters.includes(this.bossM)) {
      const near = dist(this.bossM, pl) < 32;
      if (near !== this.bossNear) { this.bossNear = near; this.ui.boss(near); }
    }
    for (const n of this.npcs) if (n.alive && !n.joined && n.rel.player >= 20 && !n.flags.storyHint && n.met) { n.flags.storyHint = true; this.say(n, '…할 얘기가 있어.', {}, 4); }
  }

  // ───────── 그리기 ─────────
  preRender() {
    const undo = super.preRender();
    const T = this.terrain;
    const s = this.s;
    const pl = s.player;
    const night = s.phase === 'night' ? 1 : s.phase === 'dusk' ? s.t / this.p.duskLen : 0;
    const dt = 1 / 60;
    const fl = 0.85 + Math.sin(this.clock * 11) * 0.08 + Math.sin(this.clock * 27) * 0.05;
    const wet = 1 - this.wx.rain * 0.4;
    const dark = Math.max(night, 1 - this.wx.light);
    const lift = (mesh, x, z, extra = 0) => { const h = T.height(x, z) + extra; mesh.position.y += h; undo.push([mesh, h]); };
    // 흩어진 동료
    for (const st of s.strays) {
      const m = this.meshes.comps.get(st.comp.id);
      if (!m) continue;
      animate(m, st.comp.moving ? (st.returning ? 6 : 1.6) : 0, dt, {});
      lift(m, st.comp.x, st.comp.z);
    }
    // 타고 있을 때: 나는 멧돼지 위
    if (this.riding) { this.pMesh.position.y += 0.75; undo.push([this.pMesh, 0.75]); }
    // 모닥불·캠프 불빛
    for (const f of this.camfires) {
      const k = Math.min(1, f.life / 30);
      f.mesh.userData.flames.forEach((m, i) => { m.scale.set(k * (1 + Math.sin(this.clock * (9 + i * 4)) * 0.1), k * (1 + Math.sin(this.clock * 13 + i) * 0.15), k); m.rotation.y += 0.05; });
      if (f.light) { f.light.position.set(f.x, T.height(f.x, f.z) + 1.6, f.z); f.light.intensity = (3 + dark * 22) * fl * wet * k; }
    }
    for (const c of this.camps) {
      if (!c.light) continue;
      c.light.intensity = c.active ? (3 + dark * 24) * fl : 0;
      if (c.active) c.fire.userData.flames.forEach((m, i) => { m.scale.y = 1 + Math.sin(this.clock * (9 + i * 4)) * 0.15; m.rotation.y += 0.05; });
      c.sign.material.opacity = clamp(1 - (dist(c, pl) - 16) / 10, 0, 1);
      if (c.mesh?.userData.flag) c.mesh.userData.flag.rotation.y = Math.sin(this.clock * 3) * 0.3;
    }
    // 잿빛 장막
    for (const G of Object.values(this.gates)) {
      if (G.open && G.fade > 0) G.fade = Math.max(0, G.fade - dt * 0.4);
      G.mat.opacity = 0.5 * G.fade * (0.85 + Math.sin(this.clock * 0.8) * 0.15);
      G.sign.material.opacity = G.open ? 0 : clamp(1 - (Math.hypot(G.sign.position.x - pl.x, G.sign.position.z - pl.z) - 14) / 10, 0, 1);
      if (G.fade <= 0 && G.sprites.length) { for (const sp of G.sprites) this.scene.remove(sp); G.sprites = []; }
      for (const sp of G.sprites) {
        if (Math.abs(sp.position.x - pl.x) > 50) continue;
        sp.position.y = sp.userData.y0 + Math.sin(this.clock * 0.6 + sp.userData.ph) * 0.4;
      }
    }
    // 밤의 잿빛 안개
    const got = s.clues.includes('ashMist');
    this.mistMat.opacity = got ? night * 0.3 : night * 0.85;
    this.mistGroup.children.forEach((sp) => {
      const u = sp.userData;
      u.ph += dt * 0.6;
      sp.position.set(Math.cos(u.ph) * u.r, Math.sin(u.ph * 1.7) * 0.6 + 0.4, Math.sin(u.ph) * u.r * 0.6);
    });
    // 우두머리의 심장
    for (const t of this.trophies) t.mesh.userData.heart.rotation.y += 0.04;
    // 보스: 경고 고리 · 붉은 심장
    const B = this.bossM;
    if (B && this.monsters.includes(B)) {
      if (B.slamT > 0) {
        const k = 1 - B.slamT / 1.2;
        this.slamRing.position.set(B.slamX, T.height(B.slamX, B.slamZ) + 0.15, B.slamZ);
        this.slamRing.scale.setScalar(5.4 * (0.3 + 0.7 * k));
        this.slamRing.material.opacity = 0.35 + 0.4 * Math.sin(this.clock * 30) * 0.5 + 0.2;
      } else this.slamRing.material.opacity = Math.max(0, this.slamRing.material.opacity - dt * 3);
      const heart = B.mesh.userData.heart;
      if (heart) heart.material.emissiveIntensity = s.clues.length >= CLUE_IDS.length ? 1.2 + Math.sin(this.clock * 6) * 0.6 : 0;
    } else this.slamRing.material.opacity = 0;
    // 껍질
    this.shellMesh.position.set(pl.x, T.height(pl.x, pl.z) + 1, pl.z);
    this.shellMesh.material.opacity = this.shellT > 0 ? 0.22 + Math.sin(this.clock * 20) * 0.06 : 0;
    // 칼빛: 가장 센 힘의 색
    const top = s.belly.slice().sort((a, b) => this.slotK(b) - this.slotK(a))[0];
    const blade = this.sword.children[0];
    if (blade?.material?.emissive) blade.material.emissive.setHex(top ? new THREE.Color(top.css).multiplyScalar(0.5).getHex() : 0x223344);
    return undo;
  }

  summary(result) {
    const s = this.s;
    const M = this.m31;
    return {
      result,
      day: s.day,
      kills: this.kills,
      joins: this.joinsTotal,
      buildsEver: [],
      restarts: M.deaths,
      minutes: Math.round(this.clock / 6) / 10,
      encounters: this.res,
      situations: this.news.filter((x) => x.near).map((x) => ({ day: x.day, kind: x.kind, text: x.text })),
      npcs: this.npcs.map((n) => ({ name: n.name, goal: n.goal, rel: Math.round(n.rel.player), state: !n.alive ? '죽음' : n.joined ? '동료' : '삶' })),
      eaten: [...M.eaten],
      recipes: [...s.recipes],
      found: M.found,
      clues: [...s.clues],
      zone: M.maxZone,
      ending: M.ending,
      upgrades: M.upgrades,
      metrics: {
        '먹은 마물 종류 수': M.eaten.size,
        '칸을 비운 횟수': M.empties,
        '섞은 요리 수': M.mixes,
        '날로 먹은 횟수': M.raws,
        '요리 수': M.cooks,
        '먹은 횟수': M.eats,
        '발견한 레시피': M.found.length,
        '길들인 마물': M.tames,
        '죽은 횟수': M.deaths,
        '모은 단서': s.clues.length,
        '간 지역': M.maxZone,
        '잠든 횟수': M.sleeps,
        '습격에 깬 횟수': M.wakes,
        '기술 쓴 횟수': M.skills,
        '탈 난 횟수': M.sick,
      },
    };
  }

  dispose() {
    this.ui.dispose?.();
    super.dispose();
  }
}

export { FOOD, ING_ORDER, SKILL, RECIPES, WIDE, NARROW, CLUES, CLUE_IDS, WEAK, ZONES, MEATS };
