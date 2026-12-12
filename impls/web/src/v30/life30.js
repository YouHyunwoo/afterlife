import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MONSTER, rng, pick } from '../v26/content26.js';
import { Life29 } from '../v29/life29.js';
import { P30, REGIONS, WEATHER, WEATHER_BY_DAY, MSTATE } from './content30.js';
import { Terrain, treeGeos } from './terrain30.js';
import { personModel, wolfModel, goblinModel, deerModel, carcassModel, animate } from './models30.js';
import { UI30 } from './ui30.js';
import * as sfx from '../v27/sfx27.js';

// P30: 살아 있는 땅.
// P29의 사람들은 그대로 두고, 그들이 사는 땅을 제대로 만든다.
//  · 지형과 지역: 화로 들판 · 꽃 핀 풀밭 · 검은 숲 · 바위 언덕 · 강 건너 안개 늪. 강은 다리·여울로만 건넌다.
//  · 생태를 가진 마물: 늑대·고블린은 굴에 살며 배고프면 사슴·사람을 사냥하고, 영역을 지키고, 다치면 굴로 물러난다.
//    밤에는 굶주린 무리가 불빛(화로·야영지)으로 몰려온다. 새벽마다 굴에서 새끼가 늘고 사슴도 새끼를 친다.
//  · 빛과 날씨: 해가 하늘을 건너고, 날마다 맑음·흐림·비·안개·폭풍. 밤에는 불빛과 등불만 밝다.
//  · 변하는 환경: 벤 나무는 쓰러져 그루터기가 되고 다시 자란다. 마른 날엔 불이 번지고 비가 끈다.
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const CELL = 6;

export class Life30 extends Life29 {
  baseParams() { return P30; }
  makeUI() { return new UI30(this); }
  introText() { return '1일 · 강과 숲과 언덕이 있는 땅. 일곱 사람과 굴에 사는 짐승들이 저마다 살아간다'; }

  // ───────── 장면 ─────────
  initScene() {
    super.initScene();
    const s = this.scene;
    this.terrain = new Terrain(this.gameSeed, this.p.mapHalf, this.p);
    s.remove(this.ground);
    this.ground = this.terrain.buildMesh();
    s.add(this.ground);
    this.groundDay = new THREE.Color(0xffffff);
    this.groundNight = new THREE.Color(0x56607a);
    this.water = this.terrain.buildWater();
    s.add(this.water, this.terrain.buildCrossings());
    // 해는 나를 따라다니며 그림자를 선명하게 만든다
    s.add(this.sun.target);
    const sc = this.sun.shadow.camera;
    sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.far = 160;
    this.sun.shadow.normalBias = 0.04;
    // 내 등불
    this.lantern = new THREE.PointLight(0xffc27a, 0, this.p.lantern, 1.4);
    s.add(this.lantern);
    // 불타는 나무를 비추는 빛(가까운 불 하나에 모은다)
    this.fireLight = new THREE.PointLight(0xff7a2a, 0, 22, 1.6);
    s.add(this.fireLight);
    // 비
    const N = 1600;
    this.rainPos = new Float32Array(N * 6);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xb8cce8, transparent: true, opacity: 0, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rainDrops = Array.from({ length: N }, () => ({ x: (Math.random() - 0.5) * 60, y: Math.random() * 24, z: (Math.random() - 0.5) * 50 }));
    s.add(this.rain);
    // 반딧불
    const F = 90;
    this.flyPos = new Float32Array(F * 3);
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(this.flyPos, 3));
    this.flies = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xd8ff7a, size: 0.32, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flies.frustumCulled = false;
    this.flyData = Array.from({ length: F }, () => ({ x: (Math.random() - 0.5) * 50, z: (Math.random() - 0.5) * 40, y: 0.5 + Math.random() * 2, ph: Math.random() * 6 }));
    s.add(this.flies);
    this.flash = 0;
    this.wx = { ...WEATHER.clear };
    // 빛 번짐(불·눈빛)
    if (this.p.bloom) {
      const r = this.renderer;
      this.composer = new EffectComposer(r);
      this.composer.addPass(new RenderPass(s, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.55, 0.5, 0.82);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.composer.setSize(window.innerWidth, window.innerHeight);
      const prevResize = this.onResize;
      window.removeEventListener('resize', prevResize);
      this.onResize = () => { prevResize(); this.composer.setSize(window.innerWidth, window.innerHeight); };
      window.addEventListener('resize', this.onResize);
    }
    // 그리기 직전: 높이 · 움직임 · 빛을 얹고, 그린 뒤 되돌린다
    const orig = this.renderer.render.bind(this.renderer);
    this.renderer.render = (scene, cam) => {
      if (this.inComposer) return orig(scene, cam);
      const undo = this.preRender();
      if (this.composer) { this.inComposer = true; this.composer.render(); this.inComposer = false; } else orig(scene, cam);
      for (const [m, h] of undo) m.position.y -= h;
    };
  }

  person(color, h = 1.6, cloak = null) { return personModel(color, h, cloak); }

  // ───────── 세계 만들기 ─────────
  genWorld() {
    const T = this.terrain;
    const r = rng(this.gameSeed + 91);
    const H = this.p.mapHalf - 4;
    const hAt = (x, z) => T.height(x, z);
    this.iconTex = new Map();
    this.props = [];
    this.huts = [];
    this.carcasses = [];
    this.fires = 0;
    this.boulders = [];
    // 나무
    const geos = (this.treeGeo = treeGeos());
    this.treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    this.burnMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, emissive: 0xff4a10, emissiveIntensity: 0.9 });
    this.charMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 1, flatShading: true });
    // 나를 가리는 나무는 비쳐 보이게
    this.fadeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, transparent: true, opacity: 0.28, depthWrite: false });
    this.faded = new Set();
    this.allTrees = [];
    const density = { forest: 0.95, meadow: 0.1, clearing: 0, rocks: 0.16, marsh: 0.3, bank: 0 };
    let tries = 0;
    while (this.allTrees.length < this.p.treeCount && tries++ < 20000) {
      const x = (r() * 2 - 1) * H;
      const z = (r() * 2 - 1) * H;
      if (Math.hypot(x, z) < this.p.lightR + 5) continue;
      const rg = T.region(x, z);
      if (r() > density[rg]) continue;
      if (T.inWater(x, z) || Math.abs(T.riverD(x, z)) < this.p.riverW / 2 + 2) continue;
      const min = rg === 'forest' ? 2.5 : 3.6;
      if (this.allTrees.some((t) => Math.abs(t.x - x) < min && Math.hypot(t.x - x, t.z - z) < min)) continue;
      const kind = rg === 'forest' || rg === 'rocks' ? (r() < 0.85 ? 'pine' : 'broad') : rg === 'marsh' ? (r() < 0.5 ? 'dead' : 'broad') : 'broad';
      const list = geos[kind];
      const geo = list[Math.floor(r() * list.length)];
      const mesh = new THREE.Mesh(geo, this.treeMat);
      const sc = 0.85 + r() * 0.5;
      mesh.scale.setScalar(sc);
      mesh.rotation.y = r() * 6;
      mesh.position.set(x, hAt(x, z) - 0.05, z);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.allTrees.push({ x, z, mesh, kind, geo, sc, wood: this.p.treeWood, state: 'tree', t: 0, wob: 0, sway: r() * 6, r: 0.45 * sc });
    }
    this.trees = this.allTrees.slice();
    // 풀 · 꽃 · 갈대
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sv = new THREE.Vector3();
    const col = new THREE.Color();
    const blade = new THREE.ConeGeometry(0.1, 0.55, 3);
    blade.translate(0, 0.27, 0);
    const GN = 3600;
    const grass = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), GN);
    for (let i = 0; i < GN; i++) {
      const x = (r() * 2 - 1) * (H + 6);
      const z = (r() * 2 - 1) * (H + 6);
      const rg = T.region(x, z);
      const inW = T.inWater(x, z);
      q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5));
      sv.setScalar(inW ? 0 : (rg === 'meadow' ? 0.9 : rg === 'rocks' ? 0.55 : 0.75) + r() * 0.6);
      m4.compose(new THREE.Vector3(x, hAt(x, z), z), q, sv);
      grass.setMatrixAt(i, m4);
      col.setHex(REGIONS[rg].grass).multiplyScalar(0.85 + r() * 0.3);
      grass.setColorAt(i, col);
    }
    grass.receiveShadow = true;
    const petals = [0xffe066, 0xffffff, 0xff9ac8, 0xb59cf0, 0xff7a5a];
    const FN = 700;
    const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0x222222 }), FN);
    let fi = 0;
    for (let k = 0; k < 6000 && fi < FN; k++) {
      const x = (r() * 2 - 1) * H;
      const z = (r() * 2 - 1) * H;
      const rg = T.region(x, z);
      if (rg !== 'meadow' && !(rg === 'clearing' && r() < 0.25) && !(rg === 'marsh' && r() < 0.15)) continue;
      m4.compose(new THREE.Vector3(x, hAt(x, z) + 0.35 + r() * 0.15, z), q.identity(), sv.setScalar(0.8 + r() * 0.8));
      flowers.setMatrixAt(fi, m4);
      flowers.setColorAt(fi, col.setHex(petals[Math.floor(r() * petals.length)]));
      fi++;
    }
    flowers.count = fi;
    const reed = new THREE.CylinderGeometry(0.025, 0.035, 1.3, 4);
    reed.translate(0, 0.65, 0);
    const RN = 600;
    const reeds = new THREE.InstancedMesh(reed, new THREE.MeshStandardMaterial({ color: 0x8a8a4a, roughness: 1 }), RN);
    let ri = 0;
    for (let k = 0; k < 8000 && ri < RN; k++) {
      const z = (r() * 2 - 1) * (H + 8);
      const x = T.riverX(z) + (r() - 0.5) * (this.p.riverW + 5) - (r() < 0.4 ? r() * 10 : 0);
      if (T.inWater(x, z) || T.crossingAt(x, z)) continue;
      const rg = T.region(x, z);
      if (rg !== 'bank' && rg !== 'marsh') continue;
      q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3));
      m4.compose(new THREE.Vector3(x, hAt(x, z), z), q, sv.setScalar(0.7 + r() * 0.7));
      reeds.setMatrixAt(ri++, m4);
    }
    reeds.count = ri;
    // 바위: 언덕엔 큰 바위(지나갈 수 없다), 다른 곳엔 작은 돌
    const BN = 120;
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x8a867c, roughness: 0.9, flatShading: true }), BN);
    let bi = 0;
    for (let k = 0; k < 6000 && bi < BN; k++) {
      const x = (r() * 2 - 1) * H;
      const z = (r() * 2 - 1) * H;
      if (Math.hypot(x, z) < this.p.lightR + 4 || T.inWater(x, z)) continue;
      const rg = T.region(x, z);
      const big = rg === 'rocks' ? r() < 0.7 : r() < 0.06;
      if (rg !== 'rocks' && r() > 0.15) continue;
      const s0 = big ? 1.0 + r() * 1.3 : 0.25 + r() * 0.35;
      if (big && this.allTrees.some((t) => Math.hypot(t.x - x, t.z - z) < s0 + 1.2)) continue;
      q.setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6));
      m4.compose(new THREE.Vector3(x, hAt(x, z) + s0 * 0.25, z), q, sv.set(s0 * (0.9 + r() * 0.4), s0 * (0.6 + r() * 0.4), s0 * (0.9 + r() * 0.4)));
      rocks.setMatrixAt(bi, m4);
      rocks.setColorAt(bi, col.setHex(0x8a867c).multiplyScalar(0.75 + r() * 0.35));
      bi++;
      if (big) this.boulders.push({ x, z, r: s0 * 0.95 });
    }
    rocks.count = bi;
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    this.scene.add(grass, flowers, reeds, rocks);
    this.grass = grass;
    // 열매 · 약초 · 상자: 지역마다 다르게
    const free = (x, z, min = 2.4) => Math.hypot(x, z) > this.p.lightR + 3 && !T.inWater(x, z)
      && !this.allTrees.some((t) => Math.hypot(t.x - x, t.z - z) < min)
      && !this.boulders.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + 1)
      && !this.props.some((o) => Math.hypot(o.x - x, o.z - z) < min);
    const place = (n, regions, make) => {
      const out = [];
      let t2 = 0;
      while (out.length < n && t2++ < 6000) {
        const x = (r() * 2 - 1) * H;
        const z = (r() * 2 - 1) * H;
        if (!regions.includes(T.region(x, z)) || !free(x, z)) continue;
        const o = make(x, z);
        o.mesh.position.y = hAt(x, z);
        out.push(o);
        this.props.push(o);
      }
      return out;
    };
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3c6a3a, roughness: 0.95, flatShading: true });
    const berryM = new THREE.MeshStandardMaterial({ color: 0xd8343e, emissive: 0x500810, roughness: 0.4 });
    this.bushes = place(this.p.berryBushes, ['meadow', 'meadow', 'clearing', 'forest'], (x, z) => {
      const g = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 + r() * 0.2, 0), leaf);
        b.position.set((r() - 0.5) * 0.8, 0.42 + r() * 0.1, (r() - 0.5) * 0.8);
        b.castShadow = true;
        g.add(b);
      }
      const berries = [];
      for (let i = 0; i < this.p.berryMax; i++) {
        const be = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), berryM);
        const a = (i / this.p.berryMax) * Math.PI * 2;
        be.position.set(Math.cos(a) * 0.6, 0.78, Math.sin(a) * 0.6);
        g.add(be);
        berries.push(be);
      }
      g.position.set(x, 0, z);
      this.scene.add(g);
      return { kind: 'bush', x, z, n: this.p.berryMax, t: 0, mesh: g, berries };
    });
    const stemM = new THREE.MeshStandardMaterial({ color: 0x4a8a4a });
    const flowerM = new THREE.MeshStandardMaterial({ color: 0xc8b0ff, emissive: 0x6a4ac0, emissiveIntensity: 0.9 });
    this.herbs = place(this.p.herbs, ['marsh', 'marsh', 'bank', 'forest'], (x, z) => {
      const g = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 4), stemM);
        st.position.set((i - 1.5) * 0.16, 0.25, (r() - 0.5) * 0.25);
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), flowerM);
        fl.position.set(st.position.x, 0.52, st.position.z);
        g.add(st, fl);
      }
      g.position.set(x, 0, z);
      this.scene.add(g);
      return { kind: 'herb', x, z, ok: true, t: 0, mesh: g };
    });
    const woodM = new THREE.MeshStandardMaterial({ color: 0x6a4428, roughness: 0.9 });
    const bandM = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.6, roughness: 0.35, emissive: 0x3a2a08 });
    this.chests = place(this.p.chests, ['rocks', 'rocks', 'marsh'], (x, z) => {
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
    // 굴: 늑대왕의 굴(숲 깊은 곳), 늑대 굴 둘(숲), 고블린 야영지(언덕)
    const spot = (regions, dmin, dmax, away = []) => {
      for (let k = 0; k < 4000; k++) {
        const a = r() * Math.PI * 2;
        const d = dmin + r() * (dmax - dmin);
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        if (Math.abs(x) > H - 4 || Math.abs(z) > H - 4) continue;
        if (!regions.includes(T.region(x, z)) || T.inWater(x, z)) continue;
        if (away.some((o) => Math.hypot(o.x - x, o.z - z) < 22)) continue;
        return { x, z };
      }
      return { x: 0, z: -40 };
    };
    this.den = spot(['forest'], 40, 56);
    const w1 = spot(['forest'], 26, 46, [this.den]);
    const w2 = spot(['forest', 'marsh'], 26, 50, [this.den, w1]);
    const g1 = spot(['rocks'], 26, 50, [this.den, w1, w2]);
    this.lairs = [
      { id: 'w1', kind: 'wolf', name: '늑대 굴', icon: '🐺', ...w1 },
      { id: 'w2', kind: 'wolf', name: '늑대 굴', icon: '🐺', ...w2 },
      { id: 'g1', kind: 'goblin', name: '고블린 야영지', icon: '👺', ...g1 },
    ];
    this.clearAround(this.den.x, this.den.z, 7);
    for (const L of this.lairs) { this.clearAround(L.x, L.z, 6); L.mesh = this.lairMesh(L); }
    this.denMesh = this.lairMesh({ kind: 'alpha', name: '늑대왕의 굴', icon: '🐺', ...this.den });
    // 사슴
    this.deer = [];
    this.herds = [spot(['meadow'], 18, 40), spot(['meadow', 'clearing'], 16, 36), spot(['marsh', 'meadow'], 20, 45)];
    for (let i = 0; i < this.p.deer; i++) this.addDeer(r);
    this.rebuildGrid();
  }

  // 굴 자리의 나무를 치운다
  clearAround(x, z, rad) {
    for (const t of this.allTrees) {
      if (Math.hypot(t.x - x, t.z - z) < rad) { this.scene.remove(t.mesh); t.state = 'gone'; }
    }
    this.allTrees = this.allTrees.filter((t) => t.state !== 'gone');
    this.trees = this.allTrees.filter((t) => t.state === 'tree');
    this.boulders = this.boulders.filter((b) => Math.hypot(b.x - x, b.z - z) > rad);
  }

  lairMesh(L) {
    const g = new THREE.Group();
    const T = this.terrain;
    const y = T.height(L.x, L.z);
    const rockM = new THREE.MeshStandardMaterial({ color: L.kind === 'goblin' ? 0x6a5e4a : 0x45454e, roughness: 0.9, flatShading: true });
    const boneM = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.7 });
    const big = L.kind === 'alpha';
    if (L.kind === 'goblin') {
      // 누더기 천막 셋 · 해골 토템 · 모닥불
      const hide = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 1, flatShading: true, side: THREE.DoubleSide });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        const tent = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.0, 5, 1, true), hide);
        tent.position.set(Math.cos(a) * 3.2, 1.0, Math.sin(a) * 3.2);
        tent.castShadow = true;
        g.add(tent);
      }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.6, 5), new THREE.MeshStandardMaterial({ color: 0x4a3420 }));
      pole.position.set(1.6, 1.3, -1.2);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), boneM);
      skull.position.set(1.6, 2.7, -1.2);
      g.add(pole, skull);
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 7), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      fire.position.y = 0.4;
      g.add(fire);
      const light = new THREE.PointLight(0xff8a3a, 0, 16, 1.6);
      light.position.y = 1.4;
      g.add(light);
      L.fire = fire;
      L.light = light;
    } else {
      // 바위 굴: 반원으로 쌓은 바위, 어두운 입구, 뼈
      const n = big ? 11 : 8;
      for (let i = 0; i < n; i++) {
        const a = Math.PI * 0.15 + (i / (n - 1)) * Math.PI * 1.4;
        const rk = new THREE.Mesh(new THREE.DodecahedronGeometry((big ? 1.1 : 0.8) + Math.random() * 0.7, 0), rockM);
        rk.position.set(Math.cos(a) * (big ? 4.4 : 3.2), 0.5 + Math.random() * 0.4, Math.sin(a) * (big ? 4.4 : 3.2));
        rk.castShadow = true;
        g.add(rk);
        this.boulders.push({ x: L.x + rk.position.x, z: L.z + rk.position.z, r: 0.9 });
      }
      const mouth = new THREE.Mesh(new THREE.CircleGeometry(big ? 3.4 : 2.4, 20), new THREE.MeshBasicMaterial({ color: 0x0e0c10, transparent: true, opacity: 0.75, depthWrite: false }));
      mouth.rotation.x = -Math.PI / 2;
      mouth.position.y = 0.04;
      g.add(mouth);
    }
    for (let i = 0; i < 6; i++) {
      const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 5), boneM);
      bone.position.set((Math.random() - 0.5) * 4, 0.06, (Math.random() - 0.5) * 4);
      bone.rotation.set(Math.PI / 2, Math.random() * 6, 0);
      g.add(bone);
    }
    // 이름 표지(가까이 가면 보인다)
    const sign = this.textSprite(`${L.icon} ${L.name}`, L.kind === 'goblin' ? '#c8e07a' : L.kind === 'alpha' ? '#ffa040' : '#d0c8d8');
    sign.position.y = big ? 5.2 : 4;
    g.add(sign);
    L.sign = sign;
    g.position.set(L.x, y, L.z);
    this.scene.add(g);
    return g;
  }

  textSprite(text, color) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 96;
    const x = c.getContext('2d');
    x.font = 'bold 44px "Pretendard","Segoe UI Emoji",sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineWidth = 8;
    x.strokeStyle = 'rgba(0,0,0,0.75)';
    x.strokeText(text, 256, 50);
    x.fillStyle = color;
    x.fillText(text, 256, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0 }));
    sp.scale.set(6, 1.1, 1);
    sp.renderOrder = 9;
    return sp;
  }

  // ───────── 장애물 ─────────
  rebuildGrid() {
    this.grid = new Map();
    const add = (o) => {
      const k = `${Math.floor(o.x / CELL)},${Math.floor(o.z / CELL)}`;
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(o);
    };
    for (const t of this.allTrees) if (t.state === 'tree' || t.state === 'burn') add(t);
    for (const b of this.boulders) add(b);
    for (const h of this.huts) add({ x: h.x, z: h.z, r: 1.4 });
  }

  // 움직인 뒤: 물에 빠지지 않게, 나무·바위에 박히지 않게
  resolve(e, px, pz, rad = 0.4) {
    const T = this.terrain;
    if (T.inWater(e.x, e.z) && !T.crossingAt(e.x, e.z)) {
      if (!T.inWater(e.x, pz) || T.crossingAt(e.x, pz)) e.z = pz;
      else if (!T.inWater(px, e.z) || T.crossingAt(px, e.z)) e.x = px;
      else if (!T.inWater(px, pz)) { e.x = px; e.z = pz; } else {
        // 물속에서 시작했다면 가까운 물가로 밀어낸다
        const d = T.riverD(e.x, e.z);
        e.x += Math.sign(d || 1) * 0.15;
      }
    } else if (px != null) {
      const c = T.crossingAt(e.x, e.z);
      if (c && c.kind === 'ford' && T.inWater(e.x, e.z)) { e.x = px + (e.x - px) * this.p.fordSlow; e.z = pz + (e.z - pz) * this.p.fordSlow; }
    }
    const cx = Math.floor(e.x / CELL);
    const cz = Math.floor(e.z / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = this.grid.get(`${cx + i},${cz + j}`);
      if (!list) continue;
      for (const o of list) {
        const dx = e.x - o.x;
        const dz = e.z - o.z;
        const min = o.r + rad;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          e.x = o.x + (dx / d) * min;
          e.z = o.z + (dz / d) * min;
        }
      }
    }
    const h = this.p.mapHalf - 1.5;
    e.x = clamp(e.x, -h, h);
    e.z = clamp(e.z, -h, h);
  }

  // 강 건너로 가려면 다리·여울을 거친다
  navTarget(e, tx, tz) {
    const T = this.terrain;
    const s1 = Math.sign(T.riverD(e.x, e.z));
    const s2 = Math.sign(T.riverD(tx, tz));
    if (s1 === s2 || !s1 || !s2) return null;
    let best = null;
    for (const c of T.crossings) {
      const cost = Math.abs(e.z - c.z) + Math.abs(tz - c.z) + (c.kind === 'ford' ? 6 : 0);
      if (!best || cost < best.cost) best = { c, cost };
    }
    const c = best.c;
    const off = this.p.riverW / 2 + 1.8;
    const rx = T.riverX(c.z);
    if (Math.abs(e.z - c.z) < this.p.bridgeW / 2 - 0.2 && Math.abs(T.riverD(e.x, e.z)) < off + 0.8) return { x: rx - s1 * (off + 0.5), z: c.z };
    return { x: rx + s1 * off, z: c.z };
  }

  moveTo(n, x, z, reach, k = 1, dt) {
    const w = this.navTarget(n, x, z);
    if (w) { super.moveTo(n, w.x, w.z, 0.3, k, dt); return false; }
    return super.moveTo(n, x, z, reach, k, dt);
  }

  // ───────── 사람 ─────────
  npcMesh(n) {
    super.npcMesh(n);
    // 야영지 모닥불이 밤에 밝힌다
    const light = new THREE.PointLight(0xff9a4a, 0, 13, 1.7);
    light.position.y = 1.2;
    n.camp.add(light);
    n.camp.userData.light = light;
    n.camp.userData.fire.material = new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    n.camp.position.y = this.terrain.height(n.home.x, n.home.z);
    this.clearAround(n.home.x, n.home.z, 3.2);
    this.rebuildGrid?.();
  }

  makePeople() {
    super.makePeople();
    // 야영지가 물가 · 굴 곁이면 옮긴다
    const T = this.terrain;
    const bad = (x, z) => T.inWater(x, z) || Math.abs(T.riverD(x, z)) < this.p.riverW / 2 + 2.5
      || this.lairs.some((L) => Math.hypot(L.x - x, L.z - z) < 16) || Math.hypot(this.den.x - x, this.den.z - z) < 20
      || this.boulders.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + 2);
    for (const n of this.npcs) {
      let { x, z } = n.home;
      for (let k = 0; k < 40 && bad(x, z); k++) {
        const a = Math.atan2(n.home.z, n.home.x) + (k % 2 ? 1 : -1) * 0.12 * Math.ceil(k / 2);
        const d = 18 + (k % 5) * 3;
        x = Math.cos(a) * d; z = Math.sin(a) * d;
      }
      n.home.x = x; n.home.z = z; n.x = x; n.z = z;
      n.camp.position.set(x, T.height(x, z), z);
      n.mesh.position.set(x, 0, z);
      this.clearAround(x, z, 3.2);
    }
    this.rebuildGrid();
  }

  buildHut(owner, x, z, quiet = false) {
    super.buildHut(owner, x, z, quiet);
    const h = this.huts[this.huts.length - 1];
    if (h?.mesh) h.mesh.position.y = this.terrain.height(h.x, h.z);
    this.rebuildGrid();
  }

  // 사람은 자기를 노리는 짐승에게만 반응한다(자거나 사슴을 쫓는 짐승은 아주 가까울 때만)
  nearestFoe(n, r) {
    let best = null;
    for (const m of this.monsters) {
      if (m.banditOf === n) continue;
      const d = dist(m, n);
      if (d >= r) continue;
      const calm = m.role === 'resident' || m.role === 'alpha' ? !(m.tgt === n && (m.state === 'fight' || m.state === 'warn')) : false;
      if (calm && d > 3.2 && !(n.act.type === 'goDen' && m.type === 'alpha')) continue;
      if (!best || d < best.d) best = { m, d };
    }
    return best?.m || null;
  }

  // 불이 났으면: 다정한 사람은 끄러 가고, 나머지는 피한다
  decide(n) {
    const fire = this.nearFire(n, 14);
    if (fire && !n.down && n.act.type !== 'fight') {
      const d = dist(fire, n);
      if (n.trait.kind > 0.55 && n.hp > n.maxHp * 0.4 && this.s.phase === 'day') { if (n.act.type !== 'douse') { n.act = { type: 'douse', tr: fire, t: 0 }; this.say(n, '불이야! 꺼야 해!', {}, 2.4); } return; }
      if (d < 6) { n.act = { type: 'flee', m: fire }; return; }
    }
    super.decide(n);
  }

  doAct(n, dt) {
    const a = n.act;
    if (a.type === 'chop' && a.tr && a.tr.state !== 'tree') { n.act = { type: 'wander' }; return; }
    if (a.type === 'douse') {
      const t = a.tr;
      if (t.state !== 'burn') { n.act = { type: 'wander' }; return; }
      this.setIcon(n, '💧');
      n.thought = '불을 끈다';
      if (this.moveTo(n, t.x, t.z, 1.9, 1.2, dt)) {
        a.t += dt;
        n.atkT = a.t % 0.6 < dt ? 0 : n.atkT;
        if (a.t > 2.2) {
          this.douse(t, n);
          n.act = { type: 'wander' };
        }
      }
      return;
    }
    super.doAct(n, dt);
  }

  // ───────── 하루 ─────────
  startDay(d) {
    const first = !this.npcs;
    const keep = this.p.deer;
    if (!first) this.p.deer = 0; // 사슴은 새벽마다 채우지 않는다(새끼를 친다)
    super.startDay(d);
    this.p.deer = keep;
    this.packT = 1e9; // 낮 무리는 굴에서 나온다
    if (first) {
      for (const L of this.lairs) { L.members = []; for (let i = 0; i < this.p[L.kind === 'wolf' ? 'wolfDenCap' : 'goblinCampCap'][0]; i++) this.spawnResident(L); }
      this.alpha.role = 'alpha';
      this.alpha.lair = { x: this.den.x, z: this.den.z, kind: 'alpha' };
      this.alpha.state = 'rest';
      this.alpha.hunger = 20;
    }
    // 날씨
    const wr = rng(this.gameSeed + d * 7919);
    const opts = WEATHER_BY_DAY[Math.min(d - 1, WEATHER_BY_DAY.length - 1)];
    this.weatherId = pick(wr, opts);
    this.weatherNext = wr() < 0.45 ? pick(wr, ['clear', 'cloudy', 'rain', 'fog']) : this.weatherId;
    this.lightningT = this.p.lightningEvery * (0.4 + wr());
    this.envSnap = this.envSnapshot();
    this.ui.render();
  }

  envSnapshot() {
    return {
      trees: this.allTrees.map((t) => ({ wood: t.wood, state: t.state === 'burn' ? 'tree' : t.state === 'falling' ? 'stump' : t.state, t: t.t })),
      lairs: this.lairs.map((L) => (L.members || []).filter((m) => this.monsters.includes(m)).length),
      deer: this.deer.length,
    };
  }

  restartDay() {
    const snap = this.envSnap;
    for (const c of this.carcasses) this.scene.remove(c.mesh);
    this.carcasses = [];
    super.restartDay();
    this.allTrees.forEach((t, i) => { const o = snap.trees[i]; if (!o) return; this.setTreeState(t, o.state, true); t.wood = o.wood; t.t = o.t; });
    for (const L of this.lairs) L.members = [];
    this.lairs.forEach((L, i) => { for (let k = 0; k < snap.lairs[i]; k++) this.spawnResident(L); });
    this.alpha.role = 'alpha';
    this.alpha.lair = { x: this.den.x, z: this.den.z, kind: 'alpha' };
    this.alpha.state = 'rest';
    this.alpha.hunger = 20;
    while (this.deer.length > snap.deer) { const d = this.deer.pop(); this.scene.remove(d.mesh); }
    while (this.deer.length < snap.deer) this.addDeer();
    this.trees = this.allTrees.filter((t) => t.state === 'tree');
    this.rebuildGrid();
    this.envSnap = snap;
  }

  toDusk() {
    super.toDusk();
    // 오늘 밤 굶주린 무리가 나올 굴에 붉은 빛기둥을 세운다
    for (const mk of this.dirMarkers || []) this.scene.remove(mk);
    const s = this.s;
    const r = rng(this.gameSeed + s.day * 31337);
    const alive = this.lairs.filter((L) => L.kind === 'wolf' || s.day >= 2);
    const n = s.day >= 3 ? 2 : 1;
    const chosen = [];
    while (chosen.length < Math.min(n, alive.length)) { const L = pick(r, alive); if (!chosen.includes(L)) chosen.push(L); }
    this.raidLairs = chosen;
    s.dirs = chosen.map((L) => Math.atan2(L.z, L.x));
    this.dirMarkers = chosen.map((L) => {
      const g = new THREE.Group();
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 26, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = 13;
      g.add(beam);
      g.userData.beam = beam;
      g.position.set(L.x, this.terrain.height(L.x, L.z), L.z);
      this.scene.add(g);
      return g;
    });
    this.ui.toast(`해질녘 · 붉은 빛기둥이 선 ${chosen.map((L) => L.name).join('·')}에서 오늘 밤 굶주린 무리가 불빛을 찾아 나온다`, 4);
    this.sit('raidLair', null, `🌙 ${chosen.map((L) => L.name).join('·')}이 술렁인다 — 밤에 불빛으로 몰려온다`, { direct: true });
    sfx.howl(0);
  }

  toNight() {
    super.toNight();
    // 굴에 사는 놈들도 배가 고프면 밤에 불빛으로 나선다
    for (const m of this.monsters) {
      if (m.role !== 'resident') continue;
      if (m.hunger > this.p.nightRaidHunger || (m.type === 'goblin' && Math.random() < 0.6)) { m.state = 'raid'; m.stateT = 0; m.raidT = this.pickRaidTarget(m); }
    }
  }

  dawn() {
    const s = this.s;
    // 밤 습격에서 살아남은 놈은 굴로 돌아가 눌러산다
    const keep = [];
    for (const m of this.monsters) {
      if (m.type === 'alpha' || m.banditOf) continue;
      if (m.role === 'resident') { keep.push(m); continue; }
      const L = m.home;
      if (L && L.members.filter((o) => this.monsters.includes(o)).length < this.lairCap(L) + 1) { m.role = 'resident'; m.lair = L; m.state = 'retreat'; L.members.push(m); keep.push(m); }
    }
    this.monsters = this.monsters.filter((m) => !keep.includes(m));
    const last = s.day >= this.p.days;
    super.dawn();
    if (last || this.over) return;
    this.monsters.push(...keep);
    // 새벽: 굴에 새끼가 늘고, 사슴도 새끼를 친다
    const born = [];
    for (const L of this.lairs) {
      L.members = L.members.filter((m) => this.monsters.includes(m));
      const cap = this.lairCap(L);
      let add = 0;
      while (L.members.length < cap && add < 2) { this.spawnResident(L); add++; }
      if (add) born.push(`${L.name} +${add}`);
    }
    const herdN = Math.min(this.p.deerBreed, this.p.deerCap - this.deer.length);
    for (let i = 0; i < herdN; i++) this.addDeer();
    for (const m of this.monsters) if (m.role === 'resident') { m.state = 'rest'; m.stateT = 0; }
    if (born.length || herdN > 0) this.ui.toast(`새벽 · ${born.join(' · ')}${herdN > 0 ? ` · 🦌 사슴 +${herdN}` : ''}`, 3);
    this.envSnap = this.envSnapshot();
  }

  lairCap(L) {
    const caps = this.p[L.kind === 'wolf' ? 'wolfDenCap' : 'goblinCampCap'];
    return caps[Math.min(this.s.day - 1, caps.length - 1)];
  }

  // ───────── 마물 ─────────
  spawn(type, x, z, opt = {}) {
    let raidFrom = null;
    if (x == null && opt.a != null && this.lairs && type !== 'bandit') {
      // 밤 습격: 가장자리가 아니라 굴에서 나온다
      const pool = this.raidLairs?.length ? this.raidLairs : this.lairs;
      raidFrom = pool.reduce((b, L) => (Math.abs(Math.atan2(Math.sin(Math.atan2(L.z, L.x) - opt.a), Math.cos(Math.atan2(L.z, L.x) - opt.a))) < Math.abs(Math.atan2(Math.sin(Math.atan2(b.z, b.x) - opt.a), Math.cos(Math.atan2(b.z, b.x) - opt.a))) ? L : b), pool[0]);
      type = raidFrom.kind;
      x = raidFrom.x + (Math.random() - 0.5) * 4;
      z = raidFrom.z + (Math.random() - 0.5) * 4;
    }
    const m = super.spawn(type, x, z, opt);
    this.reskin(m);
    m.hunger = 30 + Math.random() * 30;
    m.state = 'patrol';
    m.stateT = 0;
    m.wind = 0;
    if (raidFrom) { m.role = 'raider'; m.home = raidFrom; m.state = 'raid'; m.raidT = this.pickRaidTarget(m); }
    else if (m.banditOf) m.role = 'bandit';
    return m;
  }

  spawnResident(L) {
    const a = Math.random() * Math.PI * 2;
    const m = this.spawn(L.kind, L.x + Math.cos(a) * 2, L.z + Math.sin(a) * 2);
    m.role = 'resident';
    m.lair = L;
    m.home = L;
    m.state = 'rest';
    m.stateT = Math.random() * 10;
    L.members.push(m);
    return m;
  }

  reskin(m) {
    if (m.type === 'bandit') { const inner = m.mesh.children[0]; if (inner?.userData.limbs) { m.mesh.userData.limbs = inner.userData.limbs; m.mesh.userData.rig = inner.userData.rig; } return; }
    if (m.type === 'boar') return;
    const old = m.mesh;
    const g = m.type === 'alpha' ? wolfModel(0x3a3a44, true) : m.type === 'goblin' ? goblinModel(m.def.color) : wolfModel(m.def.color);
    if (m.type === 'alpha') g.scale.setScalar(1.75);
    if (m.type === 'wolf') g.scale.setScalar(0.95 + Math.random() * 0.2);
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex('💤'), depthTest: false, transparent: true }));
    icon.scale.set(0.8, 0.8, 1);
    icon.position.y = m.type === 'goblin' ? 2.1 : 1.9;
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

  setMIcon(m, key) {
    const ic = m.mesh.userData.icon;
    if (!ic) return;
    const e = MSTATE[key] || '';
    if (m.iconKey === e) return;
    m.iconKey = e;
    ic.visible = !!e;
    if (e) { ic.material.map = this.tex(e); ic.material.needsUpdate = true; }
  }

  hurtMonster(m, dmg, byMe) {
    const alive = m.hp > 0;
    super.hurtMonster(m, dmg, byMe);
    if (!alive || m.hp <= 0 || !this.monsters.includes(m)) return;
    // 맞으면 돌아선다(굴로 물러나는 중이 아니라면)
    if (m.state === 'retreat') return;
    const who = byMe ? this.s.player : this.live().find((n) => n.act.type === 'fight' && n.act.m === m) || null;
    if (who) { m.state = 'fight'; m.stateT = 0; m.tgt = who; }
  }

  pickRaidTarget(m) {
    // 가까운 불빛: 바깥에서 자는 사람의 야영지, 아니면 화로
    const camps = this.live().filter((n) => !n.shelter && !n.hostile && !this.huts.some((h) => h.owner === n.id)).map((n) => ({ x: n.home.x, z: n.home.z, n }));
    const hearth = { x: 0, z: 0, hearth: true };
    const all = [hearth, ...camps];
    all.sort((a, b) => dist(a, m) - dist(b, m));
    return Math.random() < 0.55 ? all[0] : hearth;
  }

  // 생태: 굴 · 영역 · 배고픔 · 사냥 · 먹기 · 물러나기 · 밤 습격
  updateMonsters(dt) {
    const s = this.s;
    const p = this.p;
    const pl = s.player;
    const night = s.phase !== 'day';
    const people = this.live().filter((n) => !n.down && !n.hostile);
    const comps = s.comps.filter((c) => !c.down);
    for (const m of [...this.monsters]) {
      if (this.paused) return;
      if (!this.monsters.includes(m)) continue;
      m.cd = Math.max(0, m.cd - dt);
      m.flash = Math.max(0, m.flash - dt);
      m.stateT = (m.stateT || 0) + dt;
      m.x += m.kx * dt * 8; m.z += m.kz * dt * 8;
      const kd = Math.exp(-12 * dt);
      m.kx *= kd; m.kz *= kd;
      m.walk = false;
      m.hunger = Math.min(100, (m.hunger || 0) + (m.type === 'goblin' ? p.goblinHunger : p.wolfHunger) * dt);
      // 불은 누구나 피한다
      const fire = this.nearFire(m, 4.5);
      if (fire && m.role !== 'bandit') {
        const a = Math.atan2(m.z - fire.z, m.x - fire.x);
        this.stepM(m, m.x + Math.cos(a) * 6, m.z + Math.sin(a) * 6, 1.2, dt);
        this.setMIcon(m, 'flee');
        this.poseM(m, dt);
        continue;
      }
      if (m.role === 'bandit') this.brainBandit(m, dt, pl);
      else if (m.role === 'raider') this.brainRaider(m, dt, people, comps);
      else this.brainResident(m, dt, people, comps, night);
      this.poseM(m, dt);
    }
  }

  // 가까운 침입자(나 · 사람 · 동료)
  intruder(m, r, people, comps) {
    const pl = this.s.player;
    let best = null;
    const consider = (o, d) => { if (d < r && (!best || d < best.d)) best = { o, d }; };
    if (!this.over) consider(pl, dist(pl, m));
    for (const n of people) consider(n, dist(n, m));
    for (const c of comps) consider(c, dist(c, m));
    return best;
  }

  brainResident(m, dt, people, comps, night) {
    const p = this.p;
    const L = m.lair || m.home;
    const home = L ? { x: L.x, z: L.z } : { x: m.x, z: m.z };
    const hp = m.hp / m.def.hp;
    const sense = m.type === 'goblin' ? p.goblinSense : p.wolfSense;
    const terr = m.type === 'alpha' ? p.denGuard + 2 : p.territoryR;
    const fromHome = dist(m, home);
    if (m.state !== 'retreat' && hp < p.retreatHp && m.type !== 'alpha') {
      m.state = 'retreat'; m.stateT = 0;
      if (dist(m, this.s.player) < 14) this.ui.float(m.x, 2, m.z, '💨', '#cfd3dc');
    }
    // 영역에 들어온 것: 경고 → 공격
    const intr = this.intruder(m, Math.min(terr, sense), people, comps);
    const inTerr = intr && dist(intr.o, home) < terr;
    switch (m.state) {
      case 'retreat': {
        this.setMIcon(m, 'retreat');
        if (fromHome > 1.5) this.stepM(m, home.x, home.z, 1.15, dt);
        else { m.hp = Math.min(m.def.hp, m.hp + p.lairRegen * dt); if (m.hp > m.def.hp * 0.8) { m.state = 'rest'; m.stateT = 0; } }
        // 몰리면 문다
        if (intr && intr.d < m.def.r + 1.2) this.attack(m, intr.o, dt);
        return;
      }
      case 'rest': {
        this.setMIcon(m, 'rest');
        m.sleep = true;
        if (fromHome > 2.5) { m.sleep = false; this.stepM(m, home.x + (m.ox ?? 0), home.z + (m.oz ?? 0), 0.6, dt); }
        const wakeR = m.type === 'alpha' ? p.denGuard : terr * 0.45;
        const active = m.type === 'goblin' ? night : (night || m.stateT > 18 + (m.id9 ??= Math.random() * 20));
        if ((intr && dist(intr.o, home) < wakeR) || m.hunger > 62 || active) {
          m.sleep = false;
          m.state = intr && dist(intr.o, home) < wakeR ? 'warn' : 'patrol';
          m.stateT = 0;
          m.tgt = intr?.o;
        }
        return;
      }
      case 'patrol': {
        m.sleep = false;
        this.setMIcon(m, 'patrol');
        // 떼: 우두머리를 따라 다닌다
        const lead = L?.members?.find((o) => this.monsters.includes(o) && o.state === 'patrol');
        if (lead && lead !== m) {
          const a = (L.members.indexOf(m) * 2.1);
          this.stepM(m, lead.x + Math.cos(a) * 2.2, lead.z + Math.sin(a) * 2.2, 0.75, dt);
        } else {
          if (!m.roam || dist(m, m.roam) < 1.5 || m.stateT > 14) {
            const a = Math.random() * Math.PI * 2;
            const rr = (m.type === 'alpha' ? 0.5 : 0.85) * terr * Math.random();
            m.roam = { x: home.x + Math.cos(a) * rr, z: home.z + Math.sin(a) * rr };
            m.stateT = 0;
          }
          this.stepM(m, m.roam.x, m.roam.z, 0.5, dt);
        }
        if (inTerr && intr.d < terr * 0.75) { m.state = 'warn'; m.stateT = 0; m.tgt = intr.o; return; }
        // 배고프면 먹을 것: 쓰러진 짐승 → 사슴 → (굶주리면) 혼자 있는 사람
        if (m.hunger > 40) {
          const car = this.carcasses.find((c) => c.meat > 0 && dist(c, m) < sense * 1.4);
          if (car) { m.state = 'eat'; m.car = car; m.stateT = 0; return; }
          const deer = this.deer.filter((d) => dist(d, m) < sense * 1.5).sort((a, b) => dist(a, m) - dist(b, m))[0];
          if (deer) { m.state = 'hunt'; m.prey = deer; m.stateT = 0; for (const o of L?.members || []) if (o !== m && o.state === 'patrol') { o.state = 'hunt'; o.prey = deer; o.stateT = 0; } return; }
          if (m.hunger > 80 && m.type !== 'alpha') {
            const lone = people.filter((n) => dist(n, m) < sense * 1.6 && !people.some((o) => o !== n && dist(o, n) < 6)).sort((a, b) => dist(a, m) - dist(b, m))[0];
            if (lone) { m.state = 'fight'; m.tgt = lone; m.stateT = 0; return; }
          }
        }
        if (m.hunger < 25 && m.stateT > 10 && !night && m.type !== 'goblin') { m.state = 'rest'; m.stateT = 0; }
        if (m.type === 'goblin' && !night && m.stateT > 12) { m.state = 'rest'; m.stateT = 0; }
        return;
      }
      case 'warn': {
        this.setMIcon(m, 'warn');
        const t = m.tgt;
        if (!t || (t.alive === false) || t.down || dist(t, home) > terr * 1.05) { m.state = 'patrol'; m.stateT = 0; return; }
        m.face = Math.atan2(t.x - m.x, t.z - m.z);
        m.alert = true;
        if (m.stateT < 0.05 && dist(m, this.s.player) < 20) sfx.growl(clamp((m.x - this.s.player.x) / 20, -1, 1));
        if (m.stateT < 0.05 && t === this.s.player && !this.warnedLair?.has(L?.id ?? 'alpha')) {
          (this.warnedLair ??= new Set()).add(L?.id ?? 'alpha');
          this.sit('lair', null, `${m.def.name}가 이를 드러낸다 — ${L?.name || '굴'}의 영역에 들어왔다`, { direct: true });
        }
        if (m.stateT > p.warnTime) { m.state = 'fight'; m.stateT = 0; m.alert = false; }
        return;
      }
      case 'fight': {
        this.setMIcon(m, 'fight');
        const t = m.tgt;
        const gone = !t || t.alive === false || t.down || t.left || t.joined || (t.hp != null && t.hp <= 0 && t !== this.s.player);
        // 굴에서 너무 멀어지면 돌아간다(굶주렸으면 끝까지 쫓는다)
        if (gone || (dist(m, home) > terr * 2.2 && m.hunger < 80) || dist(m, t) > sense * 2) { m.state = 'patrol'; m.stateT = 0; m.tgt = null; return; }
        this.attack(m, t, dt);
        return;
      }
      case 'hunt': {
        this.setMIcon(m, 'hunt');
        const d = m.prey;
        if (!d || !this.deer.includes(d)) {
          const car = this.carcasses.find((c) => c.meat > 0 && dist(c, m) < 20);
          if (car) { m.state = 'eat'; m.car = car; } else m.state = 'patrol';
          m.stateT = 0;
          return;
        }
        if (m.stateT > 25) { m.state = 'patrol'; m.stateT = 0; return; }
        this.attack(m, d, dt, 1.25);
        return;
      }
      case 'eat': {
        const c = m.car;
        if (!c || c.meat <= 0) { m.state = m.hunger > 50 ? 'patrol' : 'rest'; m.stateT = 0; return; }
        if (dist(m, c) > 1.4) { this.stepM(m, c.x, c.z, 0.9, dt); this.setMIcon(m, 'hunt'); return; }
        this.setMIcon(m, 'eat');
        m.eating = true;
        m.hunger = Math.max(0, m.hunger - (100 / p.eatTime) * dt * 0.5);
        c.meat -= dt * 0.25;
        if (m.hunger < 8) { m.state = 'rest'; m.stateT = 0; m.eating = false; }
        if (inTerr && intr.d < 4) { m.state = 'warn'; m.tgt = intr.o; m.stateT = 0; m.eating = false; }
        return;
      }
      case 'raid': {
        this.brainRaider(m, dt, people, comps);
        if (!this.s || this.s.phase === 'day') { m.state = 'retreat'; m.stateT = 0; }
        return;
      }
      default: m.state = 'patrol';
    }
  }

  // 밤 습격: 불빛(야영지 · 화로)을 향해 간다. 고블린은 먹을 것·금화를 훔쳐 달아난다.
  brainRaider(m, dt, people, comps) {
    this.setMIcon(m, 'raid');
    const pl = this.s.player;
    const near = this.intruder(m, 6, people, comps);
    if (near && near.d < 6) { this.attack(m, near.o, dt); return; }
    const t = m.raidT || (m.raidT = this.pickRaidTarget(m));
    if (t.n && (!t.n.alive || t.n.shelter)) m.raidT = { x: 0, z: 0, hearth: true };
    const tg = m.raidT;
    if (tg.hearth) {
      // 울타리가 길을 막으면 부순다
      const s = this.s;
      const tdx = -m.x; const tdz = -m.z;
      const tl = Math.hypot(tdx, tdz) || 1;
      const fence = s.fences.find((f) => { const fx = f.x - m.x; const fz = f.z - m.z; const fd = Math.hypot(fx, fz); return fd < m.def.r + 1.4 && (fx * tdx + fz * tdz) / (fd * tl || 1) > 0.3 && fd < tl; });
      if (fence) { this.attack(m, { x: fence.x, z: fence.z, fence, r: 0.5 }, dt); return; }
      this.attack(m, { x: 0, z: 0, hearth: true, r: 1.2 }, dt);
      return;
    }
    // 야영지: 고블린은 훔치고, 늑대는 그 사람을 노린다
    const n = tg.n;
    if (m.type === 'goblin') {
      if (m.loot) { this.setMIcon(m, 'scav'); const h = m.home || m.lair; if (h) this.stepM(m, h.x, h.z, 1.1, dt); if (h && dist(m, h) < 2) { m.loot = 0; m.state = 'rest'; m.role = 'resident'; m.lair = h; if (h.members && !h.members.includes(m)) h.members.push(m); } return; }
      if (dist(m, tg) > 1.5) { this.stepM(m, tg.x, tg.z, 1, dt); return; }
      if (n.inv.food > 0 || n.inv.gold > 0) {
        const what = n.inv.food > 0 ? 'food' : 'gold';
        n.inv[what]--;
        m.loot = 1;
        this.sit('theft', n, `👺 고블린이 ${n.name}의 야영지에서 ${what === 'food' ? '먹을 것' : '금화'}을 훔쳐 달아났다`);
      } else m.raidT = { x: 0, z: 0, hearth: true };
      return;
    }
    if (n && n.alive && !n.down && dist(n, tg) < 10) { this.attack(m, n, dt); return; }
    if (dist(m, tg) > 2) this.stepM(m, tg.x, tg.z, 1, dt);
    else m.raidT = { x: 0, z: 0, hearth: true };
    void pl;
  }

  brainBandit(m, dt, pl) {
    this.setMIcon(m, 'fight');
    if (!this.over && dist(m, pl) < 30) { this.attack(m, pl, dt); return; }
    this.attack(m, { x: 0, z: 0, hearth: true, r: 1.2 }, dt);
  }

  // 다가가서, 몸을 웅크렸다가(읽을 틈), 문다
  attack(m, t, dt, k = 1) {
    const reach = m.def.r + (t.r ?? 0.45) + 0.5;
    const d = dist(m, t);
    if (m.wind > 0) {
      m.wind -= dt;
      m.crouch = true;
      m.face = Math.atan2(t.x - m.x, t.z - m.z);
      if (m.wind <= 0) {
        m.crouch = false;
        m.cd = m.def.cd;
        m.lunge = 0.18;
        if (d < reach + 0.8) this.hitTarget(m, t);
      }
      return;
    }
    if (d > reach) { this.stepM(m, t.x, t.z, k, dt); return; }
    m.face = Math.atan2(t.x - m.x, t.z - m.z);
    if (m.cd <= 0) {
      m.wind = this.p.windup;
      if (dist(m, this.s.player) < 16 && Math.random() < 0.35) sfx.growl(clamp((m.x - this.s.player.x) / 16, -1, 1));
    }
  }

  hitTarget(m, t) {
    const s = this.s;
    const dmg = m.def.dmg;
    if (t === s.player) { this.hurtPlayer(dmg); return; }
    if (t.hearth) {
      s.hearthHp -= dmg;
      this.ui.hearthHit();
      sfx.hearthHit();
      this.fx.emit(8, { x: 0, z: 0, y: 1, color: 0xffa040, speed: 4, up: 3, life: 0.5, size: 0.4 });
      if (s.hearthHp <= 0) { s.hearthHp = 0; this.down('화로가 꺼졌다'); }
      return;
    }
    if (t.fence) {
      t.fence.hp -= dmg;
      this.fx.chop(t.x, t.z);
      if (t.fence.hp <= 0) { s.fences = s.fences.filter((x) => x !== t.fence); this.fx.dust(t.x, t.z); sfx.fence(); this.syncMeshes(); }
      return;
    }
    if (this.deer.includes(t)) { this.killDeer(t, dmg, m); return; }
    if (s.comps.includes(t)) { this.hurtComp(t, dmg); return; }
    if (t.needs) this.hurtNpc(t, dmg, m);
  }

  stepM(m, tx, tz, k, dt) {
    const w = this.navTarget(m, tx, tz) || { x: tx, z: tz };
    const dx = w.x - m.x;
    const dz = w.z - m.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.2) return;
    const st = Math.min(d, m.def.speed * k * dt);
    m.x += (dx / d) * st;
    m.z += (dz / d) * st;
    m.face = Math.atan2(dx, dz);
    m.walk = true;
  }

  poseM(m, dt) {
    m.lunge = Math.max(0, (m.lunge || 0) - dt);
    const face = m.face ?? 0;
    const lg = m.lunge > 0 ? Math.sin((m.lunge / 0.18) * Math.PI) * 0.6 : 0;
    m.mesh.position.set(m.x + Math.sin(face) * lg, 0, m.z + Math.cos(face) * lg);
    m.mesh.rotation.y = face;
    const wind = m.wind > 0;
    m.mat.emissive.setHex(m.flash > 0 ? 0xffffff : wind ? 0xff2a1a : 0x000000);
    m.mat.emissiveIntensity = m.flash > 0 ? 1.4 : wind ? 0.6 + Math.sin(this.clock * 40) * 0.3 : 0;
    m.mesh.userData.anim = { crouch: wind || m.crouch, sleep: m.sleep && !m.walk, eat: m.eating && !m.walk, alert: m.alert };
    if (!m.eating || m.walk) m.eating = m.state === 'eat' && !m.walk;
    if (m.mesh.userData.eyeM) m.mesh.userData.eyeM.color.setHex(wind ? 0xff3020 : m.type === 'goblin' ? 0xffe14a : m.type === 'alpha' ? 0xffb030 : 0xffd040);
    if (m.mesh.userData.icon) m.mesh.userData.icon.position.y = (m.type === 'goblin' ? 2.1 : 1.9) + Math.sin(this.clock * 3 + m.x) * 0.08;
  }

  // ───────── 사슴 ─────────
  addDeer(r = Math.random) {
    const herds = this.herds || [{ x: 25, z: 25 }];
    const hd = herds[Math.floor(r() * herds.length)];
    let x = hd.x; let z = hd.z;
    for (let k = 0; k < 30; k++) {
      x = hd.x + (r() - 0.5) * 12;
      z = hd.z + (r() - 0.5) * 12;
      if (!this.terrain.inWater(x, z)) break;
    }
    const g = deerModel();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const d = { x, z, hp: this.p.deerHp, mesh: g, mat: g.userData.mat, tx: x, tz: z, t: 0, face: 0, flash: 0, herd: hd };
    this.deer.push(d);
    return d;
  }

  updateDeer(dt) {
    const pl = this.s.player;
    const rain = this.wx.rain;
    for (const d of this.deer) {
      d.t -= dt;
      d.flash = Math.max(0, d.flash - dt);
      let threat = dist(d, pl) < 7 ? pl : null;
      for (const n of this.live()) if (!threat && dist(n, d) < 5) threat = n;
      for (const m of this.monsters) if (!threat && dist(m, d) < (m.state === 'hunt' ? 12 : 7)) threat = m;
      const fire = this.nearFire(d, 9);
      if (!threat && fire) threat = fire;
      let sp = 1.3;
      if (threat) {
        const a = Math.atan2(d.z - threat.z, d.x - threat.x) + Math.sin(this.clock * 2 + d.herd.x) * 0.4;
        d.tx = d.x + Math.cos(a) * 7;
        d.tz = d.z + Math.sin(a) * 7;
        sp = 5.6;
        // 떼가 함께 놀란다
        for (const o of this.deer) if (o !== d && o.herd === d.herd && dist(o, d) < 8 && o.t > 0.5) o.t = 0;
      } else if (d.t <= 0) {
        d.t = 3 + Math.random() * 6;
        // 떼 가운데로 모이고, 비 오면 숲 가장자리로
        const c = d.herd;
        const cx = rain > 0.3 ? c.x * 0.8 : c.x;
        d.tx = clamp(cx + (Math.random() - 0.5) * 14, -this.p.mapHalf + 3, this.p.mapHalf - 3);
        d.tz = clamp(c.z + (Math.random() - 0.5) * 14, -this.p.mapHalf + 3, this.p.mapHalf - 3);
        d.grazeT = Math.random() < 0.5 ? 2 + Math.random() * 3 : 0;
      }
      const dx = d.tx - d.x;
      const dz = d.tz - d.z;
      const l = Math.hypot(dx, dz);
      d.walk = l > 0.3 && !(d.grazeT > 0 && !threat);
      if (d.grazeT > 0) d.grazeT -= dt;
      if (d.walk) {
        const w = this.navTarget(d, d.tx, d.tz);
        const ex = w ? w.x - d.x : dx; const ez = w ? w.z - d.z : dz; const el = Math.hypot(ex, ez) || 1;
        d.x += (ex / el) * Math.min(el, sp * dt);
        d.z += (ez / el) * Math.min(el, sp * dt);
        d.face = Math.atan2(ex, ez);
      }
      d.mesh.position.set(d.x, 0, d.z);
      d.mesh.rotation.y = d.face;
      d.mesh.userData.anim = { eat: d.grazeT > 0 && !threat, alert: !!threat && !d.walk };
      d.mat.emissive.setHex(d.flash > 0 ? 0xffffff : 0);
    }
  }

  // 짐승이 사슴을 잡았다 → 쓰러진 사슴(먹이)이 남는다
  killDeer(d, dmg, by) {
    d.hp -= dmg;
    d.flash = 0.1;
    this.fx.hit(d.x, d.z, 0xaa3030);
    if (d.hp > 0) return;
    this.scene.remove(d.mesh);
    this.deer = this.deer.filter((o) => o !== d);
    this.addCarcass(d.x, d.z, 0x8a5a30);
    if (dist(d, this.s.player) < 30) this.sit('prey', null, `${by.def.name} 무리가 사슴을 쓰러뜨렸다`, { at: d });
    for (const o of this.monsters) if (o.prey === d) { o.prey = null; }
  }

  addCarcass(x, z, color) {
    const mesh = carcassModel(color);
    mesh.position.set(x, this.terrain.height(x, z), z);
    mesh.rotation.y = Math.random() * 6;
    this.scene.add(mesh);
    const c = { x, z, mesh, meat: 3, t: 0 };
    this.carcasses.push(c);
    return c;
  }

  hurtDeer(d, dmg, by) {
    const dead = super.hurtDeer(d, dmg, by);
    if (dead) this.addCarcass(d.x, d.z, 0x8a5a30).meat = 1;
    return dead;
  }

  // ───────── 나무 · 불 ─────────
  setTreeState(t, st, quiet = false) {
    t.state = st;
    t.t = 0;
    t.mesh.rotation.z = 0;
    t.mesh.rotation.x = 0;
    const y = this.terrain.height(t.x, t.z) - 0.05;
    t.mesh.position.y = y;
    if (st === 'tree') { t.mesh.geometry = t.geo; t.mesh.material = this.treeMat; t.mesh.scale.setScalar(t.sc); t.wood = this.p.treeWood; }
    if (st === 'stump') { t.mesh.geometry = this.treeGeo.stump; t.mesh.material = this.treeMat; t.mesh.scale.setScalar(t.sc); }
    if (st === 'sapling') { t.mesh.geometry = t.geo; t.mesh.material = this.treeMat; t.mesh.scale.setScalar(t.sc * 0.25); }
    if (st === 'burn') { t.mesh.material = this.burnMat; t.fireT = 0; }
    if (st === 'char') { t.mesh.material = this.charMat; t.mesh.geometry = t.kind === 'pine' ? t.geo : this.treeGeo.dead[0]; }
    this.trees = this.allTrees.filter((o) => o.state === 'tree');
    this.fires = this.allTrees.filter((o) => o.state === 'burn').length;
    if (!quiet) this.rebuildGrid();
  }

  fell(t, by) {
    t.state = 'falling';
    t.fallA = Math.random() * Math.PI * 2;
    t.t = 0;
    this.trees = this.allTrees.filter((o) => o.state === 'tree');
    sfx.treeFall(clamp((t.x - this.s.player.x) / 20, -1, 1));
    if (by !== 'player' && dist(t, this.s.player) < 20) this.ui.float(t.x, 3, t.z, '🌲 쓰러짐', '#d9a066');
  }

  ignite(t, why) {
    if (t.state !== 'tree' || this.fires >= 16) return false;
    this.setTreeState(t, 'burn');
    sfx.ignite(clamp((t.x - this.s.player.x) / 20, -1, 1));
    if (why) {
      const near = dist(t, this.s.player) < 30;
      this.sit('fire', null, `🔥 ${why}`, { at: t, alarm: near });
      if (!near) this.ui.toast(`🔥 멀리서 연기가 오른다 · ${REGIONS[this.terrain.region(t.x, t.z)].name}`, 2.5);
    }
    return true;
  }

  douse(t, by) {
    if (t.state !== 'burn') return;
    this.setTreeState(t, 'tree');
    t.wood = Math.max(1, Math.floor(this.p.treeWood / 2));
    t.mesh.material = this.charMat;
    t.scorched = true;
    this.fx.emit(16, { x: t.x, z: t.z, y: 2, color: 0xcfd8e8, speed: 2, up: 3, life: 1.2, size: 0.8, drag: 0.6 });
    if (by === 'player') {
      this.ui.float(t.x, 3, t.z, '💧 불을 껐다', '#9ad0ff');
      for (const n of this.live()) if (dist(n, t) < 18) this.relTo(n, 'player', 6);
      this.how(null, 'fire', '불 끄기', '번지기 전에 끔');
    } else if (by?.name) this.sit('fire', by, `${by.name}가 번지는 불을 껐다`, { at: t });
  }

  nearFire(o, r) {
    if (!this.fires) return null;
    let best = null;
    for (const t of this.allTrees) if (t.state === 'burn') { const d = dist(t, o); if (d < r && (!best || d < best.d)) best = { t, d }; }
    return best?.t || null;
  }

  updateEnv(dt) {
    const p = this.p;
    const wx = this.wx;
    const pl = this.s.player;
    let dirty = false;
    for (const t of this.allTrees) {
      if (t.state === 'tree') {
        if (t.wob === 0.25) { t.wob = 0.2499; t.wood--; if (t.wood <= 0) this.fell(t, dist(t, pl) < 3 ? 'player' : null); }
        continue;
      }
      t.t += dt;
      if (t.state === 'falling') {
        const k = Math.min(1, t.t / 1.1);
        const e = k * k;
        t.mesh.rotation.x = Math.cos(t.fallA) * e * 1.5;
        t.mesh.rotation.z = Math.sin(t.fallA) * e * 1.5;
        if (k >= 1) { this.fx.dust(t.x + Math.sin(t.fallA) * 2, t.z + Math.cos(t.fallA) * 2); this.setTreeState(t, 'stump', true); dirty = true; }
      } else if (t.state === 'stump' && t.t > p.saplingAfter * (wx.rain > 0.3 ? 0.7 : 1)) { this.setTreeState(t, 'sapling', true); dirty = true; } else if (t.state === 'sapling') {
        const k = Math.min(1, t.t / p.growTime);
        t.mesh.scale.setScalar(t.sc * (0.25 + 0.75 * k));
        if (k >= 1) { this.setTreeState(t, 'tree', true); dirty = true; }
      } else if (t.state === 'burn') {
        t.fireT += dt * (1 + wx.rain * 3);
        if (Math.random() < dt * 14) this.fx.emit(1, { x: t.x + (Math.random() - 0.5) * 1.6, z: t.z + (Math.random() - 0.5) * 1.6, y: 1.5 + Math.random() * 2, color: Math.random() < 0.5 ? 0xff7a2a : 0xffc04a, speed: 0.6, up: 3, gravity: -1, life: 0.9, size: 0.9 });
        if (Math.random() < dt * 3) this.fx.emit(1, { x: t.x, z: t.z, y: 4, color: 0x2a2a2a, speed: 0.4, up: 1.5, gravity: -0.5, life: 2.5, size: 1.6, drag: 0.4 });
        // 번진다(마른 날, 바람 불 때 더)
        if (Math.random() < dt) {
          const spread = p.fireSpread * wx.dry * (0.6 + wx.wind);
          if (Math.random() < spread) {
            const nb = this.allTrees.filter((o) => o.state === 'tree' && dist(o, t) < p.fireSpreadR);
            if (nb.length) this.ignite(pick(Math.random, nb));
          }
        }
        // 가까운 것은 덴다
        if ((t.hurtT = (t.hurtT || 0) + dt) > 0.5) {
          t.hurtT = 0;
          const D = p.fireDps * 0.5;
          if (dist(pl, t) < 1.8) this.hurtPlayer(D);
          for (const n of this.live()) if (!n.down && dist(n, t) < 1.6) this.hurtNpc(n, D, null);
          for (const m of [...this.monsters]) if (dist(m, t) < 1.6) this.hurtMonster(m, D, false);
        }
        if (t.fireT > p.fireBurn) { this.setTreeState(t, 'char', true); dirty = true; }
        else if (wx.rain > 0.5 && t.fireT > p.fireBurn * 0.4 && Math.random() < dt * 0.3) { this.douse(t, null); dirty = true; }
      } else if (t.state === 'char' && t.t > p.saplingAfter * 1.3) { this.setTreeState(t, 'sapling', true); dirty = true; }
    }
    if (dirty) { this.rebuildGrid(); this.fires = this.allTrees.filter((o) => o.state === 'burn').length; }
    // 쓰러진 짐승은 썩어 사라진다
    for (const c of this.carcasses) { c.t += dt; if (c.t > p.carcassLife || c.meat <= 0) { this.scene.remove(c.mesh); c.gone = true; } }
    this.carcasses = this.carcasses.filter((c) => !c.gone);
    // 맑고 마른 날: 사람이 비운 야영지 모닥불에서 불씨가 튄다
    if (wx.dry > 0.5 && this.s.phase === 'day') {
      for (const n of this.live()) {
        if (dist(n, n.home) < 14 || Math.random() > dt * p.campFireRisk * wx.dry) continue;
        const t = this.allTrees.find((o) => o.state === 'tree' && dist(o, n.home) < 8);
        if (t) this.ignite(t, `${n.name}가 비운 야영지에서 불씨가 튀어 나무에 옮겨붙었다`);
      }
    }
    // 폭풍: 번개
    if (wx.lightning) {
      this.lightningT -= dt;
      if (this.lightningT <= 0) {
        this.lightningT = p.lightningEvery * (0.5 + Math.random());
        this.flash = 0.35;
        const cand = this.trees.filter((t) => dist(t, pl) < 45);
        const t = cand.length ? pick(Math.random, cand) : null;
        sfx.thunder(t ? clamp(1 - dist(t, pl) / 45, 0, 1) : 0.3);
        if (t) {
          this.fx.pillar(t.x, t.z, 0xdfe8ff, 26, 0.35);
          this.shake = Math.max(this.shake, 0.25);
          if (Math.random() < p.lightningFire) { const old = wx.dry; wx.dry = 1; this.ignite(t, '번개가 나무를 쳤다'); wx.dry = old; } else this.sit('storm', null, '⛈ 번개가 가까이 떨어졌다', { at: t });
        }
      }
    }
  }

  // ───────── 갱신 ─────────
  update(dt) {
    const live = !this.paused && this.stop <= 0 && this.s && !this.over;
    const pl = this.s?.player;
    let prev = null;
    if (live) {
      prev = { pl: { x: pl.x, z: pl.z }, n: this.npcs?.map((n) => [n, n.x, n.z]) || [], m: this.monsters.map((m) => [m, m.x, m.z]), d: this.deer.map((d) => [d, d.x, d.z]), c: this.s.comps.map((c) => [c, c.x, c.z]) };
    }
    super.update(dt);
    if (!live || this.paused || this.over) return;
    // 물 · 나무 · 바위
    this.resolve(pl, prev.pl.x, prev.pl.z, 0.4);
    for (const [n, x, z] of prev.n) if (n.alive && !n.left && !n.joined && !n.hostileM && !n.down) this.resolve(n, x, z, 0.4);
    for (const [m, x, z] of prev.m) if (this.monsters.includes(m)) this.resolve(m, x, z, m.def.r * 0.8);
    for (const [d, x, z] of prev.d) if (this.deer.includes(d)) this.resolve(d, x, z, 0.5);
    for (const [c, x, z] of prev.c) this.resolve(c, x, z, 0.4);
    this.updateWeather(dt);
    this.updateEnv(dt);
    // 지역에 들어서면 알려 준다
    const rg = this.terrain.region(pl.x, pl.z);
    if (rg !== this.regionNow) { this.regionNow = rg; this.regionT = 0; }
    this.regionT = (this.regionT || 0) + dt;
    if (this.regionT > 1 && this.regionShown !== rg && rg !== 'bank') { this.regionShown = rg; this.ui.region(REGIONS[rg]); }
    // 굴 울음
    if (this.s.phase !== 'day' && Math.random() < dt * 0.04) { const L = pick(Math.random, this.lairs); sfx.howl(clamp((L.x - pl.x) / 40, -1, 1)); }
  }

  updateWeather(dt) {
    const s = this.s;
    const id = s.phase === 'day' && s.t > this.p.dayLen * 0.5 ? this.weatherNext : this.weatherId;
    if (id !== this.weatherShown) {
      if (this.weatherShown && this.weatherShown !== id) this.ui.toast(`${WEATHER[id].icon} 날씨가 바뀐다 · ${WEATHER[id].name}`, 2.2);
      this.weatherShown = id;
    }
    const W = WEATHER[id];
    const k = 1 - Math.exp(-dt * 0.5);
    for (const key of ['rain', 'fog', 'light', 'wind', 'dry']) this.wx[key] += (W[key] - this.wx[key]) * k;
    this.wx.lightning = !!W.lightning;
    this.wx.id = id;
    sfx.ambient({ rain: this.wx.rain, wind: this.wx.wind * 0.8 + 0.1, fire: this.fires ? Math.min(1, this.fires / 4) * clamp(1 - (this.nearFireD ?? 99) / 30, 0, 1) : 0 });
  }

  // ───────── 상호작용 ─────────
  nearest() {
    const pl = this.s.player;
    const burn = this.nearFire(pl, 2.6);
    if (burn) return { kind: 'fire', o: burn, d: dist(burn, pl), r: 2.6 };
    const base = super.nearest();
    if (base && base.kind !== 'tree') return base;
    const car = this.carcasses.find((c) => c.meat >= 1 && dist(c, pl) < 1.9);
    if (car) return { kind: 'carcass', o: car, d: dist(car, pl), r: 1.9 };
    return base;
  }

  interact() {
    const n = this.nearest();
    if (n?.kind === 'fire') {
      if (this.player.chopCd > 0) return;
      this.player.chopCd = 0.35;
      n.o.beat = (n.o.beat || 0) + 1;
      this.fx.emit(6, { x: n.o.x, z: n.o.z, y: 1.2, color: 0xffa040, speed: 3, up: 2, life: 0.4, size: 0.4 });
      sfx.chop();
      this.ui.float(n.o.x, 2.4, n.o.z, `${n.o.beat}/3`, '#9ad0ff');
      if (n.o.beat >= 3) { n.o.beat = 0; this.douse(n.o, 'player'); }
      return;
    }
    if (n?.kind === 'carcass') {
      n.o.meat -= 1;
      this.s.food++;
      sfx.wood();
      this.ui.float(n.o.x, 1.4, n.o.z, '🍖+1', '#ffd27a');
      this.ui.render();
      return;
    }
    super.interact();
  }

  // ───────── 그리기 ─────────
  preRender() {
    const dt = Math.min(0.05, (this.clock - (this.lastPre ?? this.clock)) || 1 / 60);
    this.lastPre = this.clock;
    const T = this.terrain;
    const s = this.s;
    const pl = s.player;
    const undo = [];
    const lift = (mesh, x, z, extra = 0) => {
      if (!mesh || !mesh.visible) return;
      const h = T.height(x, z) + extra;
      mesh.position.y += h;
      undo.push([mesh, h]);
    };
    const animOf = (mesh, x, z, extra) => {
      const u = mesh.userData;
      const sp = u.lx != null ? Math.hypot(x - u.lx, z - u.lz) / Math.max(dt, 1e-3) : 0;
      u.lx = x; u.lz = z;
      u.sp = (u.sp ?? 0) * 0.7 + Math.min(12, sp) * 0.3;
      animate(mesh, u.sp, Math.max(dt, 1 / 120), extra || u.anim || {});
    };
    const P = this.player;
    animOf(this.pMesh, pl.x, pl.z, { attack: P.slashT < 0.16 ? P.slashT / 0.16 : null });
    lift(this.pMesh, pl.x, pl.z, T.crossingAt(pl.x, pl.z)?.kind === 'bridge' ? Math.max(0, 0.32 - T.height(pl.x, pl.z)) : 0);
    for (const n of this.npcs || []) {
      if (!n.mesh.visible) continue;
      const work = ['chop', 'build', 'forage', 'gather', 'open', 'douse'].includes(n.act.type) && !n.walk;
      animOf(n.mesh, n.x, n.z, { work, attack: (n.atkT ?? 9) < 0.2 ? n.atkT / 0.2 : null });
      lift(n.mesh, n.x, n.z, n.down ? 0 : (T.crossingAt(n.x, n.z)?.kind === 'bridge' ? Math.max(0, 0.32 - T.height(n.x, n.z)) : 0));
    }
    for (const c of s.comps) {
      const m = this.meshes.comps.get(c.id);
      if (!m) continue;
      animOf(m, c.x, c.z, { attack: (c.atkT ?? 9) < 0.18 ? c.atkT / 0.18 : null });
      lift(m, c.x, c.z);
    }
    for (const m of this.monsters) { animOf(m.mesh, m.x, m.z); lift(m.mesh, m.x, m.z, T.crossingAt(m.x, m.z)?.kind === 'bridge' ? Math.max(0, 0.32 - T.height(m.x, m.z)) : 0); }
    for (const d of this.deer) { animOf(d.mesh, d.x, d.z); lift(d.mesh, d.x, d.z); }
    // 나무는 바람에 흔들린다
    const wind = this.wx.wind;
    for (const t of this.allTrees) {
      if (t.state !== 'tree' && t.state !== 'sapling' && t.state !== 'burn') continue;
      if (Math.abs(t.x - pl.x) > 45 || Math.abs(t.z - pl.z) > 40) continue;
      const w = Math.sin(this.clock * (1.1 + wind) + t.sway) * (0.012 + wind * 0.05);
      t.mesh.rotation.z = w + (t.wob > 0 ? Math.sin(t.wob * 60) * t.wob * 0.4 : 0);
      t.mesh.rotation.x = w * 0.6;
    }
    // 카메라와 나 사이(나보다 앞쪽 · 아래쪽 화면)의 나무는 비친다
    const fadeNow = new Set();
    for (const t of this.allTrees) {
      if (t.state !== 'tree' && t.state !== 'sapling') continue;
      const dz = t.z - pl.z;
      const dx = Math.abs(t.x - pl.x);
      if (dz > -1.2 && dz < 5.5 && dx < 2.4 + dz * 0.15) fadeNow.add(t);
    }
    for (const t of this.faded) if (!fadeNow.has(t) && t.mesh.material === this.fadeMat) t.mesh.material = this.treeMat;
    for (const t of fadeNow) if (t.mesh.material === this.treeMat) t.mesh.material = this.fadeMat;
    this.faded = fadeNow;
    // 물 흐름
    if (this.water) this.water.userData.tex.offset.y -= dt * 0.25;
    // 빛: 해의 자리, 날씨, 밤
    const phase = s.phase;
    const dayK = phase === 'day' ? s.t / this.p.dayLen : phase === 'dusk' ? 1 : 0;
    const sa = Math.PI * (0.12 + 0.76 * dayK);
    const night = phase === 'night' ? 1 : phase === 'dusk' ? s.t / this.p.duskLen : 0;
    const L = this.wx.light;
    this.sun.position.set(pl.x + Math.cos(sa) * 48, 12 + Math.sin(sa) * 38, pl.z + 18);
    this.sun.target.position.set(pl.x, 0, pl.z);
    this.sun.intensity *= L * (0.75 + 0.25 * Math.sin(sa));
    this.hemi.intensity *= (0.55 + 0.45 * L) * (1 - night * 0.55);
    this.moon.intensity *= 0.75;
    const grey = new THREE.Color(0x6a7280);
    const cloud = 1 - L;
    this.scene.background.lerp(grey.multiplyScalar(1 - night * 0.85), cloud * 0.7);
    this.scene.fog.color.copy(this.scene.background);
    this.scene.fog.near *= this.wx.fog;
    this.scene.fog.far *= 0.55 + 0.45 * this.wx.fog;
    // 번개
    if (this.flash > 0) {
      this.flash -= dt;
      const f = this.flash > 0.22 || (this.flash > 0.05 && this.flash < 0.12) ? 1 : 0;
      this.hemi.intensity += f * 2.2;
      this.scene.background.lerp(new THREE.Color(0xdfe6ff), f * 0.6);
    }
    // 비에 젖은 땅
    this.ground.material.color.multiplyScalar(1 - this.wx.rain * 0.22);
    this.ground.material.roughness = 0.96 - this.wx.rain * 0.4;
    // 등불 · 야영지 · 굴의 불
    const dark = Math.max(night, 1 - L) ;
    this.lantern.position.set(pl.x + 0.3, T.height(pl.x, pl.z) + 2.2, pl.z + 0.3);
    this.lantern.intensity = night * 9 * (0.95 + Math.sin(this.clock * 13) * 0.05);
    const fl = 0.85 + Math.sin(this.clock * 11) * 0.08 + Math.sin(this.clock * 27) * 0.05;
    const wet = 1 - this.wx.rain * 0.5;
    for (const n of this.npcs || []) {
      const li = n.camp.userData.light;
      if (!li) continue;
      const on = n.camp.userData.fire.visible && n.camp.visible;
      li.intensity = on ? (1.5 + dark * 9) * fl * wet : 0;
      n.camp.userData.fire.scale.setScalar((0.8 + Math.sin(this.clock * 9 + n.home.x) * 0.15) * wet);
    }
    for (const Lr of this.lairs) {
      if (Lr.light) { Lr.light.intensity = (1 + dark * 10) * fl * wet; Lr.fire.scale.setScalar(0.85 + Math.sin(this.clock * 10) * 0.15); }
      const d = Math.hypot(Lr.x - pl.x, Lr.z - pl.z);
      Lr.sign.material.opacity = clamp(1 - (d - 18) / 10, 0, 1);
    }
    const dd = Math.hypot(this.den.x - pl.x, this.den.z - pl.z);
    this.denMesh.children[this.denMesh.children.length - 1].material.opacity = clamp(1 - (dd - 20) / 10, 0, 1);
    // 불타는 나무 빛
    let nf = null;
    if (this.fires) for (const t of this.allTrees) if (t.state === 'burn') { const d = dist(t, pl); if (!nf || d < nf.d) nf = { t, d }; }
    this.nearFireD = nf?.d;
    if (nf) { this.fireLight.position.set(nf.t.x, T.height(nf.t.x, nf.t.z) + 3, nf.t.z); this.fireLight.intensity = (12 + night * 30) * fl; } else this.fireLight.intensity = 0;
    this.burnMat.emissiveIntensity = 0.7 + Math.sin(this.clock * 12) * 0.3;
    // 비
    const rn = this.wx.rain;
    this.rain.material.opacity = rn * 0.55;
    if (rn > 0.02) {
      const wx = this.wx.wind * 6;
      const camY = T.height(pl.x, pl.z);
      for (let i = 0; i < this.rainDrops.length; i++) {
        const r = this.rainDrops[i];
        r.y -= dt * 26;
        r.x += dt * wx;
        if (r.y < 0) { r.y = 18 + Math.random() * 6; r.x = (Math.random() - 0.5) * 60; r.z = (Math.random() - 0.5) * 50; if (Math.random() < 0.03 * rn) this.fx.emit(1, { x: pl.x + r.x, z: pl.z + r.z, y: camY + 0.1, color: 0x9ab0d0, speed: 0.8, up: 0.8, gravity: 3, life: 0.25, size: 0.25 }); }
        const x = pl.x + ((r.x + 30) % 60 + 60) % 60 - 30;
        const z = pl.z + r.z;
        const b = i * 6;
        this.rainPos[b] = x; this.rainPos[b + 1] = camY + r.y; this.rainPos[b + 2] = z;
        this.rainPos[b + 3] = x - wx * 0.04; this.rainPos[b + 4] = camY + r.y + 0.9; this.rainPos[b + 5] = z;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    // 반딧불(밤 · 풀밭 · 늪)
    const showFly = night * (1 - rn) * (this.regionNow === 'forest' || this.regionNow === 'rocks' ? 0.3 : 1);
    this.flies.material.opacity = showFly * 0.9;
    if (showFly > 0.02) {
      this.flyData.forEach((f, i) => {
        f.ph += dt;
        const x = pl.x + f.x + Math.sin(f.ph * 0.7) * 1.5;
        const z = pl.z + f.z + Math.cos(f.ph * 0.5) * 1.5;
        this.flyPos[i * 3] = x; this.flyPos[i * 3 + 1] = T.height(x, z) + f.y + Math.sin(f.ph * 1.3) * 0.4; this.flyPos[i * 3 + 2] = z;
      });
      this.flies.geometry.attributes.position.needsUpdate = true;
    }
    // 숲에선 잎이 떨어진다
    if (this.regionNow === 'forest' && Math.random() < dt * (2 + this.wx.wind * 6)) {
      this.fx.emit(1, { x: pl.x + (Math.random() - 0.5) * 24, z: pl.z + (Math.random() - 0.5) * 18, y: 6, color: Math.random() < 0.5 ? 0x6a8a3a : 0x9a7a3a, speed: 0.5 + this.wx.wind * 2, up: -0.5, gravity: 0.5, life: 4, size: 0.35, drag: 0.3 });
    }
    // 카메라는 땅 높이를 따라간다
    const ch = T.height(pl.x, pl.z);
    this.camera.position.y += ch;
    this.camera.lookAt(pl.x, ch, pl.z);
    if (this.bloomPass) this.bloomPass.strength = 0.35 + night * 0.45;
    // 불빛 고리 · 조준 · 베기도 땅 위로
    lift(this.aim, this.mouse.x, this.mouse.z, 0.02);
    lift(this.slashMesh, pl.x, pl.z);
    for (const mk of this.dirMarkers || []) { mk.position.y = 0; lift(mk, mk.position.x, mk.position.z); }
    void dark;
    return undo;
  }

  dispose() {
    super.dispose();
    sfx.ambient({ rain: 0, wind: 0, fire: 0 });
  }
}
