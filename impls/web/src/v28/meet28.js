import * as THREE from 'three';
import { BRANCHES, BRANCH, JOBS, NAMES, MONSTER, COMPANION, rng, pick } from '../v26/content26.js';
import { P28, TRADE, ENC, ENC_KINDS, BANDIT, VARIANTS, VARIANT_NAME, PERSONA, BOAR } from './content28.js';
import { UI28 } from './ui28.js';
import { Fx } from '../v27/fx27.js';
import * as sfx from '../v27/sfx27.js';

// P28(gem P03 · 가설 H02): NPC 만남 상황.
// 하루에 NPC 넷이 저마다 상황(사냥 중·위험에 처함·적대·도움 필요)에 처해 있다. 어떻게 푸느냐에 따라 합류·관계·기울기가 달라진다.
// 운명 나무는 없다. 쓰러지면 그날 새벽부터 다시(같은 사람·같은 상황).
const HEARTH = { x: 0, z: 0, r: 1.2 };
const METHOD = { fight: '싸움', persuade: '설득', help: '도움', ignore: '외면', steal: '가로챔', flee: '피함', share: '나눠 받음' };
const LOST = ['죽음', '끌려감'];

export class Meet28 {
  constructor(container, protoId, proto, params, variant) {
    this.container = container;
    this.protoId = protoId;
    this.proto = proto;
    this.variant = variant || '';
    this.p = { ...P28, ...(this.baseParams?.() || {}), ...(proto.params28?.trade ? TRADE : {}), ...(proto.params28 || {}) };
    this.questions = proto.questions;
    this.startedAt = new Date().toISOString();
    this.clock = 0;
    this.log = [];
    this.paused = false;
    this.over = false;
    this.stop = 0;
    this.shake = 0;
    this.gameSeed = 1 + Math.floor(Math.random() * 1e9);
    this.kills = 0;
    this.joinsTotal = 0;
    this.buildsEver = [];
    this.seen = new Set();
    this.res = [];
    this.restarts = 0;
    this.monsters = [];
    this.shadows = [];
    this.encs = [];
    this.meshes = { comps: new Map(), fences: new Map() };
    this.player = { rollT: 0, rollCd: 0, slashCd: 0, slashT: 9, hitT: 9, dirX: 0, dirZ: 1, chopCd: 0 };

    this.initScene();
    this.fx = new Fx(this.scene);
    this.genWorld();
    this.ui = this.makeUI ? this.makeUI() : new UI28(this);
    this.s = this.freshState();
    this.syncMeshes();
    this.startDay(1);
    this.ui.toast(this.introText?.() || '1일 · 빛기둥이 선 곳마다 누군가 저마다의 사정에 처해 있다', 4.5);

    this.last = performance.now();
    const loop = (now) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.render(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  freshState() {
    return {
      day: 1, phase: 'day', t: 0,
      player: { x: 0, z: 3, hp: this.p.playerHp },
      wood: 4,
      fences: [],
      comps: [],
      tilt: { courage: 0, guard: 0, purify: 0 },
      gain: { courage: 0, guard: 0, purify: 0 },
      builds: [],
      hearthHp: this.p.hearthHp,
      nid: 1,
      dirs: [],
      avoided: [], // 피했거나 외면한 도적: 밤에 무리와 함께 온다
      debt: 0, // 값을 치른 도적의 빚: 그날 밤 마물이 준다(맞바꿈판)
    };
  }

  ev(type, data = {}) { this.log.push({ t: Math.round(this.clock * 10) / 10, type, day: this.s?.day, ...data }); }

  shares() {
    const t = this.s.tilt;
    const avg = (t.courage + t.guard + t.purify) / 3;
    const raw = {};
    let sum = 0;
    for (const b of BRANCHES) {
      raw[b] = Math.min(this.p.shareMax, Math.max(this.p.shareMin, 1 / 3 + (t[b] - avg) / 100));
      sum += raw[b];
    }
    for (const b of BRANCHES) raw[b] /= sum;
    return raw;
  }

  addTilt(b, why, amount = this.p.tiltStep) {
    const s = this.s;
    if (s.gain[b] >= this.p.tiltDayCap) return;
    s.gain[b] += amount;
    s.tilt[b] += amount;
    this.ui.tiltFlash(b, why, amount);
  }

  // ───────── 세계 ─────────
  genWorld() {
    const r = rng(this.gameSeed);
    this.trees = [];
    const leafMats = [0x2f5a35, 0x2a5030, 0x36633a, 0x284a2e].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }));
    const bark = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
    const cone1 = new THREE.ConeGeometry(1.3, 2.4, 7);
    const cone2 = new THREE.ConeGeometry(0.95, 1.9, 7);
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 1, 6);
    let tries = 0;
    while (this.trees.length < 48 && tries++ < 3000) {
      const x = (r() * 2 - 1) * (this.p.mapHalf - 3);
      const z = (r() * 2 - 1) * (this.p.mapHalf - 3);
      if (Math.hypot(x, z) < this.p.lightR + 4) continue;
      if (this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.4)) continue;
      const g = new THREE.Group();
      const lm = leafMats[Math.floor(r() * leafMats.length)];
      const c1 = new THREE.Mesh(cone1, lm);
      c1.position.y = 1.9;
      c1.castShadow = true;
      const c2 = new THREE.Mesh(cone2, lm);
      c2.position.y = 3.1;
      c2.castShadow = true;
      const tr = new THREE.Mesh(trunkGeo, bark);
      tr.position.y = 0.5;
      g.add(c1, c2, tr);
      g.scale.setScalar(0.8 + r() * 0.5);
      g.rotation.y = r() * 6;
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.trees.push({ x, z, mesh: g });
    }
    const tuft = new THREE.ConeGeometry(0.12, 0.5, 4);
    const grass = new THREE.InstancedMesh(tuft, new THREE.MeshStandardMaterial({ color: 0x4f6b3e, roughness: 1 }), 900);
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.4, 0), new THREE.MeshStandardMaterial({ color: 0x5e6066, roughness: 0.9, flatShading: true }), 70);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sv = new THREE.Vector3();
    for (let i = 0; i < 900; i++) {
      q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.4, r() * 6, (r() - 0.5) * 0.4));
      sv.setScalar(0.6 + r() * 0.9);
      m4.compose(new THREE.Vector3((r() * 2 - 1) * this.p.mapHalf, 0.2, (r() * 2 - 1) * this.p.mapHalf), q, sv);
      grass.setMatrixAt(i, m4);
    }
    for (let i = 0; i < 70; i++) {
      const x = (r() * 2 - 1) * this.p.mapHalf;
      const z = (r() * 2 - 1) * this.p.mapHalf;
      q.setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6));
      sv.set(0.6 + r() * 1.4, 0.4 + r() * 0.6, 0.6 + r() * 1.4);
      m4.compose(new THREE.Vector3(Math.hypot(x, z) < 4 ? x + 8 : x, 0.1, z), q, sv);
      rocks.setMatrixAt(i, m4);
    }
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    this.scene.add(grass, rocks);
  }

  person(color, h = 1.6, cloak = null) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, h * 0.78, 10), mat);
    body.position.y = h * 0.39;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 14, 10), new THREE.MeshStandardMaterial({ color: 0xe8d6bf, roughness: 0.6 }));
    head.position.y = h * 0.78 + 0.27;
    head.castShadow = true;
    g.add(body, head);
    if (cloak != null) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.55, h * 0.62, 10, 1, true, Math.PI * 0.6, Math.PI * 0.8), new THREE.MeshStandardMaterial({ color: cloak, roughness: 0.9, side: THREE.DoubleSide }));
      c.position.y = h * 0.42;
      c.rotation.y = Math.PI;
      g.add(c);
    }
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    g.add(shadow);
    g.userData.body = body;
    g.userData.mat = mat;
    return g;
  }

  iconSprite(icon) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(10,10,20,0.75)';
    x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2); x.fill();
    x.font = '72px "Segoe UI Emoji","Apple Color Emoji",sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(icon, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    sp.scale.set(1.3, 1.3, 1);
    sp.renderOrder = 10;
    return sp;
  }

  groundTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#7f8a72';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const v = 100 + Math.random() * 60;
      x.fillStyle = `rgba(${v * 0.8},${v},${v * 0.7},${0.08 + Math.random() * 0.12})`;
      const s = 1 + Math.random() * 5;
      x.fillRect(Math.random() * 256, Math.random() * 256, s, s);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(14, 14);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  initScene() {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    this.container.appendChild(r.domElement);
    this.canvas = r.domElement;
    const s = (this.scene = new THREE.Scene());
    this.bgDay = new THREE.Color(0x2b3a5a);
    this.bgDusk = new THREE.Color(0x4a2f45);
    this.bgNight = new THREE.Color(0x080a18);
    s.background = this.bgDay.clone();
    s.fog = new THREE.Fog(0x2b3a5a, 40, 95);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 300);
    this.camDist = 1;
    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x2a2418, 1);
    this.sun = new THREE.DirectionalLight(0xffefd2, 1.6);
    this.sun.position.set(20, 40, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    const sc = this.sun.shadow.camera;
    sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.far = 140;
    this.moon = new THREE.DirectionalLight(0x6c7cff, 0);
    this.moon.position.set(-20, 30, -10);
    s.add(this.hemi, this.sun, this.moon);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(this.p.mapHalf * 2 + 60, this.p.mapHalf * 2 + 60), new THREE.MeshStandardMaterial({ color: 0x55664a, map: this.groundTexture(), roughness: 1 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    s.add(this.ground);
    this.groundDay = new THREE.Color(0x55664a);
    this.groundNight = new THREE.Color(0x26304a);
    const stoneM = new THREE.MeshStandardMaterial({ color: 0x6a6560, roughness: 0.9, flatShading: true });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), stoneM);
      st.position.set(Math.cos(a) * 1.15, 0.22, Math.sin(a) * 1.15);
      st.rotation.set(a, a * 2, 0);
      st.castShadow = true;
      s.add(st);
    }
    const logM = new THREE.MeshStandardMaterial({ color: 0x3e2a1c, roughness: 1 });
    for (let i = 0; i < 3; i++) {
      const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.6, 6), logM);
      lg.rotation.z = Math.PI / 2;
      lg.rotation.y = (i / 3) * Math.PI;
      lg.position.y = 0.2;
      s.add(lg);
    }
    this.flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const core = new THREE.MeshBasicMaterial({ color: 0xffe3a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.7, 12, 1, true), this.flameMat);
    this.flame.position.y = 1.15;
    this.flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.1, 10, 1, true), core);
    this.flame2.position.y = 0.9;
    this.hearthLight = new THREE.PointLight(0xffa040, 30, 34, 1.5);
    this.hearthLight.position.set(0, 2.5, 0);
    this.hearthLight.castShadow = true;
    this.hearthLight.shadow.mapSize.set(512, 512);
    s.add(this.flame, this.flame2, this.hearthLight);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(this.p.lightR - 0.08, this.p.lightR, 96), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.6, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.glow = new THREE.Mesh(new THREE.RingGeometry(this.p.lightR - 1.6, this.p.lightR, 96), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = 0.025;
    s.add(this.ring, this.glow);
    this.pMesh = this.person(0x4a7bd1, 1.7, 0x22304f);
    this.sword = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 1.25), new THREE.MeshStandardMaterial({ color: 0xdfe6f0, metalness: 0.8, roughness: 0.25, emissive: 0x223344 }));
    blade.position.z = 0.75;
    this.sword.add(blade);
    this.sword.position.set(0.45, 1.0, 0);
    this.pMesh.add(this.sword);
    s.add(this.pMesh);
    this.aim = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.38, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
    this.aim.rotation.x = -Math.PI / 2;
    this.aim.position.y = 0.04;
    s.add(this.aim);
    const arc = new THREE.RingGeometry(0.9, this.p.slashRange + 0.2, 24, 3, -this.p.slashArc / 2, this.p.slashArc);
    const cols = [];
    const pos = arc.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const rr = Math.hypot(pos.getX(i), pos.getY(i));
      const v = Math.max(0, 1 - Math.abs((rr - 0.9) / (this.p.slashRange - 0.7) - 0.65) * 1.6);
      cols.push(v, v, v);
    }
    arc.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    this.slashMesh = new THREE.Mesh(arc, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.slashMesh.rotation.x = -Math.PI / 2;
    this.slashMesh.position.y = 0.9;
    s.add(this.slashMesh);

    this.keys = new Set();
    this.ndc = new THREE.Vector2();
    this.mouse = new THREE.Vector3();
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.onKey = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      sfx.unlock();
      const k = e.key.toLowerCase();
      if (e.type === 'keyup') { this.keys.delete(k); return; }
      if (this.keys.has(k)) return;
      this.keys.add(k);
      if (k === 'm') { const mu = sfx.toggleMute(); this.ui.toast(mu ? '소리 끔 (M)' : '소리 켬 (M)', 1.2); this.ui.render(); return; }
      if (this.paused || this.over) return;
      if (k === 'e') this.interact();
      if (this.onKeyExtra?.(k)) return;
      if (k === 'f') this.placeFence();
      if (k === 'shift') this.roll();
      if (k === 'n' && this.s.phase === 'day') { this.s.t = this.p.dayLen; this.ev('skipDay'); }
      if (k === 'escape') this.ui.menu();
    };
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('pointerdown', () => sfx.unlock());
    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    });
    this.canvas.addEventListener('pointerdown', (e) => { if (e.button === 0 && !this.paused) this.slash(); });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.camDist = THREE.MathUtils.clamp(this.camDist * (e.deltaY > 0 ? 1.1 : 0.9), 0.6, 1.8);
    }, { passive: false });
    this.onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.w = w;
      this.h = h;
    };
    window.addEventListener('resize', this.onResize);
    this.onResize();
  }

  syncMeshes() {
    const s = this.s;
    const ids = new Set(s.comps.map((c) => c.id));
    for (const [id, m] of this.meshes.comps) if (!ids.has(id)) { this.scene.remove(m); this.meshes.comps.delete(id); }
    for (const c of s.comps) {
      if (this.meshes.comps.has(c.id)) continue;
      const col = BRANCH[c.branch].color;
      const m = this.person(col, 1.5, new THREE.Color(col).multiplyScalar(0.45).getHex());
      const gemM = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: col }));
      gemM.position.y = 2.15;
      m.add(gemM);
      m.userData.gem = gemM;
      m.position.set(c.x, 0, c.z);
      this.scene.add(m);
      this.meshes.comps.set(c.id, m);
    }
    const fids = new Set(s.fences.map((f) => f.id));
    for (const [id, m] of this.meshes.fences) if (!fids.has(id)) { this.scene.remove(m); this.meshes.fences.delete(id); }
    for (const f of s.fences) {
      if (this.meshes.fences.has(f.id)) continue;
      const m = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 1 });
      for (let i = -1; i <= 1; i++) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.3, 6), mat);
        post.position.set(i * 1.05, 0.65, 0);
        post.castShadow = true;
        m.add(post);
      }
      for (const y of [0.45, 0.95]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.12), mat);
        rail.position.y = y;
        m.add(rail);
      }
      m.userData.mat = mat;
      m.position.set(f.x, 0, f.z);
      m.rotation.y = f.rot;
      this.scene.add(m);
      this.meshes.fences.set(f.id, m);
    }
    const last = s.builds[s.builds.length - 1];
    const col = last ? BRANCH[last.branch].color : 0xff8a2a;
    this.flameMat.color.set(col);
    this.hearthLight.color.set(last ? col : 0xffa040);
    this.ring.material.color.set(last ? col : 0xffb347);
    this.glow.material.color.set(last ? col : 0xffb347);
    this.flameColor = col;
  }

  // ───────── 만남 ─────────
  startDay(d) {
    const s = this.s;
    s.day = d;
    s.phase = 'day';
    s.t = 0;
    s.gain = { courage: 0, guard: 0, purify: 0 };
    s.avoided = [];
    s.debt = 0;
    this.dawnSnap = JSON.stringify(s);
    const r = rng(this.gameSeed + d * 7919);
    const kinds = [...ENC_KINDS];
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    const base = r() * Math.PI * 2;
    const names = [...NAMES];
    const sh = this.shares();
    const byShare = () => { const x = r(); return x < sh.courage ? 'courage' : x < sh.courage + sh.guard ? 'guard' : 'purify'; };
    this.encs = kinds.slice(0, this.p.encPerDay).map((kind, i) => {
      const a = base + (i / this.p.encPerDay) * Math.PI * 2 + (r() - 0.5) * 0.6;
      const dist = this.p.encDistMin + r() * (this.p.encDistMax - this.p.encDistMin);
      const branch = kind === 'hunt' ? 'courage' : kind === 'help' ? (r() < 0.5 ? 'guard' : 'purify') : byShare();
      const job = pick(r, JOBS.filter((j) => j.branch === branch));
      const name = names.splice(Math.floor(r() * names.length), 1)[0];
      const variant = this.p.trade ? pick(r, VARIANTS[kind]) : null;
      const persona = this.p.trade ? pick(r, PERSONA) : null;
      return this.makeEnc({ id: `${d}-${kind}`, kind, job, branch, name, x: Math.cos(a) * dist, z: Math.sin(a) * dist, r, variant, persona });
    });
    this.ev('day', { encs: this.encs.map((e) => `${e.kind}${e.variant ? `/${e.variant}` : ''}:${e.job.id}`), shares: sh });
    this.ui.render();
  }

  makeEnc({ id, kind, job, branch, name, x, z, r, variant = null, persona = null }) {
    const def = ENC[kind];
    const e = { id, kind, job, branch, name, x, z, hx: x, hz: z, state: 'wait', seen: false, done: false, hp: 100, t: 0, face: 0, variant, persona };
    const mesh = this.person(kind === 'hostile' ? 0x4a3a44 : 0xa8aeb8, 1.6, kind === 'hostile' ? 0x2a1a22 : 0x55504a);
    if (kind === 'hostile') {
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.55, 8), new THREE.MeshStandardMaterial({ color: 0x2a1a22 }));
      hood.position.y = 1.85;
      mesh.add(hood);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 1), new THREE.MeshStandardMaterial({ color: 0xb0b6c0, metalness: 0.7, roughness: 0.3 }));
      blade.position.set(0.45, 0.9, 0.5);
      mesh.add(blade);
    }
    const icon = this.iconSprite(def.icon);
    icon.position.y = 3;
    mesh.add(icon);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.9, 22, 14, 1, true), new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 11;
    mesh.add(beam);
    mesh.userData.icon = icon;
    mesh.userData.beam = beam;
    mesh.position.set(x, 0, z);
    this.scene.add(mesh);
    e.mesh = mesh;
    e.extra = [];
    if (kind === 'hunt') {
      e.state = 'fight';
      if (variant === 'boar') {
        // 멧돼지에게 밀리는 사냥꾼: 돕지 않으면 쓰러진다
        e.hp = this.p.huntNpcHp;
        e.maxHp = this.p.huntNpcHp;
        this.spawn('boar', x + 3, z, { enc: e });
      } else {
        for (let i = 0; i < this.p.huntWolves; i++) {
          const a = (i / this.p.huntWolves) * Math.PI * 2;
          this.spawn('wolf', x + Math.cos(a) * 3.2, z + Math.sin(a) * 3.2, { enc: e });
        }
      }
      e.cd = 0;
      // 사냥감: 쓰러진 사슴
      const deer = new THREE.Group();
      const dm = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9, flatShading: true });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 0.6), dm);
      body.position.y = 0.3;
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.7), dm);
      neck.position.set(0.8, 0.25, 0.2);
      const ant = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.6, 4), new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }));
      ant.position.set(0.95, 0.5, 0.5);
      ant.rotation.x = 1.2;
      deer.add(body, neck, ant);
      deer.position.set(x + 1.8, 0, z - 1.2);
      deer.rotation.y = r() * 6;
      this.scene.add(deer);
      e.deer = { x: x + 1.8, z: z - 1.2, mesh: deer, taken: false };
      e.extra.push(deer);
    } else if (kind === 'danger') {
      // 맞바꿈판: 다른 만남을 시작하면 그때 먼 곳에서 터진다(겹침)
      e.at = this.p.trade ? Infinity : this.p.dangerAt[0] + r() * (this.p.dangerAt[1] - this.p.dangerAt[0]);
      e.state = 'wander';
    } else if (kind === 'hostile') {
      e.state = 'block';
    } else if (kind === 'help' && variant === 'sick') {
      // 앓는 사람: 둘레의 그림자를 정화하면 낫는다
      e.state = 'sick';
      e.cured = 0;
      mesh.rotation.z = Math.PI / 2;
      mesh.position.y = 0.35;
      for (let i = 0; i < this.p.cureShadows; i++) {
        const a = r() * Math.PI * 2;
        const d = 5 + r() * 4;
        this.addShadow(x + Math.cos(a) * d, z + Math.sin(a) * d, e);
      }
    } else if (kind === 'help') {
      e.state = 'trapped';
      e.chops = 0;
      e.hp = this.p.carriedHp;
      mesh.rotation.z = Math.PI / 2;
      mesh.position.y = 0.35;
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 3.4, 8), new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1, flatShading: true }));
      log.rotation.z = Math.PI / 2;
      log.rotation.y = 0.7;
      log.position.set(x, 0.55, z);
      log.castShadow = true;
      this.scene.add(log);
      e.log = log;
      e.extra.push(log);
    }
    return e;
  }

  // 상황을 푼 결과를 남긴다. method: 싸움·설득·도움·외면·가로챔·피함, outcome: 합류·관계+·떠남·죽음 …
  resolve(e, method, outcome, line) {
    if (e.done) return;
    e.done = true;
    e.method = method;
    e.outcome = outcome;
    this.res.push({ day: this.s.day, kind: e.kind, job: e.job.name, method, outcome });
    this.ev('resolve', { kind: e.kind, method, outcome });
    if (line) this.ui.toast(line, 3.5);
    this.ui.render();
  }

  removeEnc(e, fade = true) {
    if (e.gone) return;
    e.gone = true;
    if (fade) this.fx.ring(e.x, e.z, ENC[e.kind].color, 3, 0.6);
    this.scene.remove(e.mesh);
    for (const x of e.extra) this.scene.remove(x);
  }

  addShadow(x, z, cure = null) {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(cure ? 0.95 : 0.75, 20), new THREE.MeshBasicMaterial({ color: cure ? 0x5a2f8a : 0x3a1f5a, transparent: true, opacity: 0.85, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.05, z);
    this.scene.add(mesh);
    this.shadows.push({ x, z, mesh, t: Math.random(), cure });
  }

  personaLine(e) { return e.persona ? ` ${e.persona.join}` : ''; }

  offerJoin(e, method, text) {
    this.ui.meet({
      who: `${ENC[e.kind].icon} ${e.persona ? `${e.persona.name} ` : ''}${e.name}`, job: e.job, branch: e.branch, text: text + this.personaLine(e),
      onYes: () => this.join(e, () => { this.removeEnc(e, false); this.resolve(e, method, '합류'); }, () => { this.resolve(e, method, '보냄'); e.state = 'leave'; e.t = 0; }),
      onNo: () => { this.resolve(e, method, '보냄'); e.state = 'leave'; e.t = 0; },
    });
  }

  updateEncs(dt) {
    const s = this.s;
    const pl = s.player;
    for (const e of this.encs) {
      if (e.gone) continue;
      e.t += dt;
      const dist = Math.hypot(e.x - pl.x, e.z - pl.z);
      if (!e.seen && dist < 12 && (e.kind !== 'danger' || e.state !== 'wander')) {
        e.seen = true;
        this.seen.add(e.id);
        this.ev('seen', { kind: e.kind });
        sfx.talk();
        if (this.p.trade && e.kind !== 'danger' && s.phase === 'day') {
          const d = this.encs.find((x) => x.kind === 'danger' && x.state === 'wander' && !x.gone);
          if (d) d.at = Math.min(d.at, s.t + this.p.dangerDelay);
        }
        this.ui.render();
      }
      if (e.state === 'leave') {
        const a = Math.atan2(e.z, e.x);
        e.x += Math.cos(a) * 4 * dt;
        e.z += Math.sin(a) * 4 * dt;
        e.face = Math.atan2(Math.cos(a), Math.sin(a));
        if (Math.hypot(e.x, e.z) > this.p.mapHalf + 2 || e.t > 12) this.removeEnc(e);
        continue;
      }
      if (e.kind === 'hunt') this.updHunt(e, dt, dist);
      else if (e.kind === 'danger') this.updDanger(e, dt, dist);
      else if (e.kind === 'hostile') this.updHostile(e, dt, dist);
      else if (e.kind === 'help') this.updHelp(e, dt, dist);
    }
  }

  updHunt(e, dt, dist) {
    if (e.state !== 'fight' && e.state !== 'won') return;
    const wolves = this.monsters.filter((m) => m.enc === e);
    if (e.state === 'fight') {
      e.cd -= dt;
      const w = wolves.sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z))[0];
      if (w) {
        e.face = Math.atan2(w.x - e.x, w.z - e.z);
        if (e.cd <= 0 && Math.hypot(w.x - e.x, w.z - e.z) < 3) {
          e.cd = this.p.huntNpcCd;
          e.atkT = 0;
          this.fx.hit(w.x, w.z, w.def.color);
          this.hurtMonster(w, this.p.huntNpcDmg, false);
        }
      }
      if (!wolves.length) {
        e.state = 'won';
        if (e.helped) {
          this.addTilt('courage', '사냥을 함께해 용기 쪽으로');
          if (dist < 14) this.huntReward(e);
        } else {
          this.resolve(e, e.seen ? METHOD.ignore : null, '혼자 이김', e.seen ? `${e.name}(${e.job.name})가 혼자 늑대를 물리치고 떠났다` : null);
          e.state = 'leave';
          e.t = 0;
        }
      }
    } else if (e.state === 'won' && e.helped && !e.done && dist < 3 && !this.paused) {
      this.huntReward(e);
    }
  }

  // 함께 사냥한 뒤: 동료냐 몫이냐(맞바꿈판)
  huntReward(e) {
    const text = '"덕분에 살았군. 네 칼솜씨라면 밤도 버티겠어. 함께 가지."';
    if (!this.p.trade) { this.offerJoin(e, METHOD.fight, text); return; }
    const w = this.p.huntShareWood;
    this.ui.choice({
      eyebrow: `🏹 ${e.persona.name} ${e.name} · ${e.job.name}(${BRANCH[e.branch].name})`, color: ENC.hunt.css,
      title: e.variant === 'boar' ? '멧돼지를 함께 쓰러뜨렸다' : '늑대를 함께 몰아냈다',
      text: `${text}${this.personaLine(e)} — 아니면 사냥감을 나눠 갈 텐가?`,
      opts: [
        { k: 'join', label: '◆ 동료로 들인다', desc: `동료 칸을 하나 쓴다 (${this.s.comps.length}/${this.p.slots})`, c: BRANCH[e.branch].css },
        { k: 'share', label: `🍖 몫을 나눠 받는다`, desc: `🪵+${w} · 체력 가득. 사냥꾼은 제 길을 간다`, c: '#ffd27a' },
        { k: 'no', label: '그냥 보낸다', desc: '아무것도 받지 않는다', c: '#aab3c6' },
      ],
    }, {
      join: () => this.join(e, () => { this.removeEnc(e, false); this.resolve(e, METHOD.fight, '합류'); }, () => { this.resolve(e, METHOD.fight, '보냄'); e.state = 'leave'; e.t = 0; }),
      share: () => {
        this.s.wood += w;
        this.s.player.hp = this.p.playerHp;
        if (e.deer) { e.deer.taken = true; this.scene.remove(e.deer.mesh); }
        sfx.wood();
        this.ui.float(e.x, 2.4, e.z, `🪵+${w}`, '#d9a066');
        this.resolve(e, METHOD.share, '몫 받음', `${e.name}: "공평하군. 잘 가라."`);
        e.state = 'leave'; e.t = 0;
      },
      no: () => { this.resolve(e, METHOD.fight, '보냄'); e.state = 'leave'; e.t = 0; },
    });
  }

  updDanger(e, dt, dist) {
    const s = this.s;
    if (e.state === 'wander') {
      if (s.phase === 'day' && s.t >= e.at) {
        e.state = 'danger';
        e.timer = this.p.dangerTime;
        if (e.variant === 'drag') {
          // 고블린이 끌고 간다: 지도 끝에 닿으면 끝
          for (let i = 0; i < 3; i++) this.spawn('goblin', e.x + (i - 1) * 1.4, e.z + 1.2, { enc: e });
        } else {
          for (let i = 0; i < this.p.dangerMobs; i++) {
            const a = (i / this.p.dangerMobs) * Math.PI * 2;
            this.spawn(i % 2 ? 'goblin' : 'wolf', e.x + Math.cos(a) * 2.6, e.z + Math.sin(a) * 2.6, { enc: e, circle: a });
          }
        }
        sfx.trial();
        this.ui.alert(e);
        this.ev('danger', {});
      }
      return;
    }
    if (e.state !== 'danger') return;
    const mobs = this.monsters.filter((m) => m.enc === e);
    if (e.variant === 'drag') {
      const a = Math.atan2(e.z, e.x);
      if (mobs.length) { e.x += Math.cos(a) * this.p.dragSpeed * dt; e.z += Math.sin(a) * this.p.dragSpeed * dt; }
      e.face = Math.atan2(-Math.cos(a), -Math.sin(a));
      e.timer = Math.max(0, (this.p.mapHalf - Math.max(Math.abs(e.x), Math.abs(e.z))) / this.p.dragSpeed);
      if (e.timer <= 0 && mobs.length) {
        for (const m of mobs) { this.scene.remove(m.mesh); m.dead = true; }
        this.monsters = this.monsters.filter((m) => !m.dead);
        sfx.farewell();
        this.resolve(e, e.seen ? METHOD.ignore : null, '끌려감', `✝ ${e.name}(${e.job.name})가 어둠 너머로 끌려갔다`);
        this.removeEnc(e);
        return;
      }
    } else {
      e.timer -= dt;
      e.face += dt * 3;
    }
    if (!mobs.length) {
      e.state = 'saved';
      this.addTilt('courage', '위험에 처한 사람을 구해 용기 쪽으로');
      this.ui.banner(`${e.name}를 구했다`, `${e.job.name} · ${BRANCH[e.branch].name} — 바로 동료가 된다`, BRANCH[e.branch].css);
      this.join(e, () => { this.removeEnc(e, false); this.resolve(e, METHOD.fight, '합류'); }, () => { this.resolve(e, METHOD.fight, '보냄'); e.state = 'leave'; e.t = 0; });
      return;
    }
    if (e.timer <= 0) {
      for (const m of mobs) { m.enc = null; }
      this.fx.kill(e.x, e.z, 0xff3a3a);
      sfx.farewell();
      this.resolve(e, e.seen ? METHOD.ignore : null, '죽음', `✝ ${e.name}(${e.job.name})를 구하지 못했다`);
      e.mesh.rotation.z = Math.PI / 2;
      e.mesh.position.y = 0.35;
      e.mesh.userData.beam.visible = false;
      e.mesh.userData.icon.visible = false;
      e.dead = true;
    }
  }

  updHostile(e, dt, dist) {
    if (e.state === 'block') {
      e.face = Math.atan2(this.s.player.x - e.x, this.s.player.z - e.z);
      if (dist < 5 && !this.paused) {
        e.seen = true;
        this.seen.add(e.id);
        this.ui.hostile(e, {
          fight: () => {
            e.state = 'fight';
            e.mesh.visible = false;
            const m = this.spawn('bandit', e.x, e.z, { banditOf: e });
            m.mesh.position.set(e.x, 0, e.z);
            if (e.variant === 'gang') for (let i = 0; i < this.p.gangGoblins; i++) this.spawn('goblin', e.x + (i ? 2 : -2), e.z + 1.5, {});
            this.ui.toast(e.variant === 'gang' ? '도적 무리가 덤벼든다! 두목을 쓰러뜨리면 굴복한다' : '도적이 칼을 뽑았다! 쓰러뜨리면 굴복한다', 2.5);
          },
          bribe: () => {
            if (this.s.wood < this.p.bribeWood) { sfx.deny(); this.ui.toast(`🪵 나무가 모자라다(${this.p.bribeWood})`, 1.5); e.state = 'block'; this.pushBack(e); return; }
            this.s.wood -= this.p.bribeWood;
            this.addTilt('guard', '말로 풀어 수호 쪽으로');
            if (this.p.trade) this.s.debt++;
            this.resolve(e, METHOD.persuade, '관계+', `${e.name}: "…고맙군. 이 빚은 잊지 않지."${this.p.trade ? ' 오늘 밤 그의 무리가 화로 둘레를 지켜 준다' : ' 도적이 길을 비켰다'}`);
            e.state = 'leave';
            e.t = 0;
          },
          flee: () => {
            this.resolve(e, METHOD.flee, '밤에 옴', `${e.name}: "도망쳐 봐야 소용없다. 밤에 찾아가지."`);
            this.s.avoided.push({ name: e.name, gang: e.variant === 'gang' });
            e.state = 'leave';
            e.t = 0;
          },
        });
      }
    }
  }

  pushBack(e) {
    const pl = this.s.player;
    const a = Math.atan2(pl.z - e.z, pl.x - e.x);
    pl.x = e.x + Math.cos(a) * 6;
    pl.z = e.z + Math.sin(a) * 6;
  }

  banditYield(m) {
    const e = m.banditOf;
    this.scene.remove(m.mesh);
    this.monsters = this.monsters.filter((o) => o !== m);
    e.x = m.x; e.z = m.z;
    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.visible = true;
    e.mesh.userData.beam.visible = false;
    e.state = 'yield';
    this.fx.ring(e.x, e.z, 0xffffff, 4, 0.6);
    sfx.hit(true);
    this.ui.meet({
      who: `⚔ ${e.name}`, job: e.job, branch: e.branch,
      text: `무릎을 꿇었다. "졌다… 네 밑에서라면 칼을 다시 바로 쓸 수 있겠지."${this.personaLine(e)}${this.p.trade ? ' (싸움으로 다쳐 부상 상태로 합류한다)' : ''}`,
      yes: '동료로 들인다', no: '살려 보낸다',
      onYes: () => { if (this.p.trade) e.injured = true; this.join(e, () => { this.removeEnc(e, false); this.resolve(e, METHOD.fight, '굴복·합류'); }, () => { this.resolve(e, METHOD.fight, '굴복·보냄'); e.state = 'leave'; e.t = 0; }); },
      onNo: () => { this.resolve(e, METHOD.fight, '굴복·보냄'); e.state = 'leave'; e.t = 0; },
    });
  }

  updHelp(e, dt, dist) {
    const s = this.s;
    if (e.state === 'follow') {
      const pl = s.player;
      const dx = pl.x - e.x;
      const dz = pl.z - e.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.8) {
        const st = Math.min(d - 1.8, this.p.followSpeed * dt);
        e.x += (dx / d) * st;
        e.z += (dz / d) * st;
        e.face = Math.atan2(dx, dz);
        e.walk = true;
      } else e.walk = false;
      if (!e.ambushed && Math.hypot(e.x, e.z) < e.startDist * 0.55) {
        e.ambushed = true;
        for (let i = 0; i < this.p.ambushWolves; i++) {
          const a = Math.atan2(e.z, e.x) + (i ? 0.6 : -0.6);
          this.spawn('wolf', e.x + Math.cos(a) * 9, e.z + Math.sin(a) * 9, { enc: e });
        }
        this.ui.toast('늑대가 다친 사람의 냄새를 맡았다!', 2.5);
        sfx.night();
      }
      if (this.inLight(e.x, e.z)) {
        e.state = 'arrived';
        this.addTilt(e.branch === 'purify' ? 'purify' : 'guard', `다친 사람을 데려와 ${BRANCH[e.branch === 'purify' ? 'purify' : 'guard'].name} 쪽으로`, this.p.tiltHelp);
        this.offerJoin(e, METHOD.help, '"여기까지 데려다줘서 고맙소. 이 은혜는 곁에서 갚겠소."');
      }
    }
  }

  hurtEnc(e, dmg) {
    e.hp -= dmg;
    this.fx.hit(e.x, e.z, 0xff6a6a);
    if (e.hp > 0) return;
    this.fx.kill(e.x, e.z, 0xff3a3a);
    sfx.farewell();
    if (e.kind === 'hunt') this.resolve(e, e.helped ? METHOD.fight : e.seen ? METHOD.ignore : null, '죽음', `✝ ${e.name}(${e.job.name})가 멧돼지에게 쓰러졌다`);
    else this.resolve(e, METHOD.help, '죽음', `✝ 데려오던 ${e.name}(${e.job.name})가 늑대에게 쓰러졌다`);
    e.dead = true;
    e.state = 'dead';
    e.mesh.rotation.z = Math.PI / 2;
    e.mesh.position.y = 0.35;
    for (const m of this.monsters) if (m.enc === e) m.enc = null;
  }

  // 해질녘: 풀지 않은 상황을 정리한다
  closeEncs() {
    for (const e of this.encs) {
      if (e.gone || e.done) { if (!e.gone && (e.dead || e.state === 'yield' || e.state === 'won')) this.removeEnc(e); continue; }
      if (e.kind === 'help' && e.state === 'follow') continue; // 밤에도 따라온다
      if (e.kind === 'danger' && e.state === 'danger') continue; // 시간이 다할 때까지 이어진다
      if (e.kind === 'danger') {
        this.resolve(e, null, '일어나지 않음');
      } else if (e.kind === 'hostile') {
        this.s.avoided.push({ name: e.name, gang: e.variant === 'gang' });
        this.resolve(e, e.seen ? METHOD.ignore : null, '밤에 옴');
      } else if (e.kind === 'hunt') {
        if (e.helped) this.resolve(e, METHOD.fight, '말없이 떠남');
        else this.resolve(e, e.seen ? METHOD.ignore : null, '혼자 이김');
        for (const m of this.monsters) if (m.enc === e) { this.scene.remove(m.mesh); m.dead = true; }
        this.monsters = this.monsters.filter((m) => !m.dead);
      } else if (e.kind === 'help') {
        this.resolve(e, e.seen ? METHOD.ignore : null, e.state === 'sick' ? '앓는 채 밤' : '깔린 채 밤');
      }
      this.removeEnc(e);
    }
  }

  // ───────── 하루 ─────────
  toDusk() {
    const s = this.s;
    s.phase = 'dusk';
    s.t = 0;
    for (const sh of this.shadows) this.scene.remove(sh.mesh);
    this.shadows = [];
    this.closeEncs();
    const r = rng(this.gameSeed + s.day * 104729);
    const nd = s.day >= this.p.twoDirsFromDay ? 2 : 1;
    const base = r() * Math.PI * 2;
    s.dirs = [];
    for (let i = 0; i < nd; i++) s.dirs.push(base + i * (Math.PI * (0.6 + r() * 0.8)));
    this.dirMarkers = s.dirs.map((a) => {
      const g = new THREE.Group();
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 26, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = 13;
      g.add(beam);
      g.userData.beam = beam;
      g.position.set(Math.cos(a) * (this.p.mapHalf - 3), 0, Math.sin(a) * (this.p.mapHalf - 3));
      this.scene.add(g);
      return g;
    });
    sfx.dusk();
    const bandits = s.avoided.length ? ` · 도적 ${s.avoided.length}명이 무리와 함께 온다` : '';
    this.ui.toast(`해질녘 · 붉은 빛기둥 쪽에서 무리가 온다${bandits}`, 3.5);
  }

  toNight() {
    const s = this.s;
    s.phase = 'night';
    s.t = 0;
    const r = rng(this.gameSeed + s.day * 15485863);
    const n0 = this.p.packBase + this.p.packPerDay * (s.day - 1);
    const n = s.debt ? Math.max(1, Math.round(n0 * (1 - this.p.debtNightCut * s.debt))) : n0;
    if (s.debt) this.ui.toast(`값을 치른 도적의 무리가 화로 둘레를 지킨다 · 마물 ${n0} → ${n}`, 3.5);
    this.spawnQueue = [];
    for (let i = 0; i < n; i++) {
      const type = s.day >= this.p.goblinFromDay && r() < 0.4 ? 'goblin' : 'wolf';
      this.spawnQueue.push({ at: (i / n) * this.p.spawnSpread, type, a: s.dirs[i % s.dirs.length] + (r() - 0.5) * 0.35 });
    }
    s.avoided.forEach((b, i) => {
      this.spawnQueue.push({ at: 2 + i * 2, type: 'bandit', a: s.dirs[0] });
      if (b.gang) for (let k = 0; k < this.p.gangGoblins; k++) this.spawnQueue.push({ at: 2.5 + i * 2 + k * 0.4, type: 'goblin', a: s.dirs[0] + (k ? 0.12 : -0.12) });
    });
    this.spawnQueue.sort((a, b) => a.at - b.at);
    sfx.night();
    this.ev('night', { count: n, bandits: s.avoided.length });
  }

  dawn() {
    const s = this.s;
    for (const m of this.monsters) this.scene.remove(m.mesh);
    this.monsters = [];
    for (const mk of this.dirMarkers || []) this.scene.remove(mk);
    this.dirMarkers = [];
    for (const e of this.encs) {
      if (!e.gone && e.kind === 'help' && e.state === 'follow') this.resolve(e, METHOD.help, '밤을 넘김');
      this.removeEnc(e, false);
    }
    if (s.day >= this.p.days) { this.finish('done'); return; }
    for (const c of s.comps) if (c.down) { c.down = false; c.hp = COMPANION[c.branch].hp / 2; }
    s.hearthHp = this.p.hearthHp;
    s.player.hp = this.p.playerHp;
    this.startDay(s.day + 1);
    sfx.dawn();
    this.ui.toast(`${s.day}일 새벽 · 새로운 넷이 저마다의 사정에 처해 있다`, 3);
  }

  inLight(x, z) { return Math.hypot(x - HEARTH.x, z - HEARTH.z) <= this.p.lightR; }

  // ───────── 마물 ─────────
  spawn(type, x, z, opt = {}) {
    const def = type === 'bandit' ? { ...BANDIT, hp: this.p.banditHp, dmg: this.p.banditDmg, speed: this.p.banditSpeed }
      : type === 'boar' ? { ...BOAR, hp: this.p.boarHp ?? BOAR.hp, dmg: this.p.boarDmg ?? BOAR.dmg } : MONSTER[type];
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.8, emissive: 0x000000, flatShading: true });
    const eyeM = new THREE.MeshBasicMaterial({ color: type === 'goblin' ? 0xffe14a : 0xff3030 });
    let eyeY; let eyeZ;
    if (type === 'goblin') {
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 7), mat);
      body.position.y = 0.6; body.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat);
      head.position.y = 1.35;
      g.add(body, head);
      eyeY = 1.4; eyeZ = 0.27;
    } else if (type === 'bandit') {
      const p = this.person(def.color, 1.65, 0x2a1a22);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 1.1), new THREE.MeshStandardMaterial({ color: 0xb0b6c0, metalness: 0.7, roughness: 0.3 }));
      blade.position.set(0.45, 0.9, 0.6);
      p.add(blade);
      p.userData.mat.emissive = new THREE.Color(0);
      g.add(p);
      g.userData.matOverride = p.userData.mat;
      eyeY = 1.6; eyeZ = 0.26;
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 1.3), mat);
      body.position.y = 0.6; body.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.55), mat);
      head.position.set(0, 0.85, 0.8);
      const ear1 = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.25, 4), mat);
      ear1.position.set(-0.15, 1.15, 0.7);
      const ear2 = ear1.clone();
      ear2.position.x = 0.15;
      g.add(body, head, ear1, ear2);
      eyeY = 0.92; eyeZ = 1.08;
    }
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), eyeM);
      eye.position.set(sx * 0.13, eyeY, eyeZ);
      g.add(eye);
    }
    if (x == null) {
      const d = this.p.mapHalf - 3;
      x = Math.cos(opt.a) * d;
      z = Math.sin(opt.a) * d;
    }
    if (type === 'boar') {
      g.scale.setScalar(1.6);
      const tuskM = new THREE.MeshStandardMaterial({ color: 0xf0e6cc });
      for (const sx of [-1, 1]) {
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 5), tuskM);
        tusk.position.set(sx * 0.16, 0.7, 1.1);
        tusk.rotation.x = -1.1;
        g.add(tusk);
      }
    }
    g.position.set(x, 0, z);
    this.scene.add(g);
    const m = { type, def, hp: def.hp, x, z, cd: 0, mesh: g, mat: g.userData.matOverride || mat, flash: 0, kx: 0, kz: 0, bob: Math.random() * 6, enc: opt.enc || null, circle: opt.circle, banditOf: opt.banditOf || null };
    this.monsters.push(m);
    return m;
  }

  hurtMonster(m, dmg, byMe) {
    m.hp -= dmg;
    if (dmg >= 2) m.flash = 0.1;
    if (byMe && m.enc && m.enc.kind === 'hunt') m.enc.helped = true;
    if (m.hp > 0) return;
    if (m.banditOf) { this.banditYield(m); return; }
    this.scene.remove(m.mesh);
    this.monsters = this.monsters.filter((o) => o !== m);
    this.kills++;
    this.fx.kill(m.x, m.z, m.def.color);
    sfx.kill();
    if (byMe) this.addTilt('courage', '마물을 베어 용기 쪽으로');
    if (m.type !== 'bandit') {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20), new THREE.MeshBasicMaterial({ color: 0x3a1f5a, transparent: true, opacity: 0.85, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(m.x, 0.05, m.z);
      this.scene.add(mesh);
      this.shadows.push({ x: m.x, z: m.z, mesh, t: Math.random() });
    }
  }

  // ───────── 행동 ─────────
  slash() {
    const P = this.player;
    if (P.slashCd > 0 || this.over) return;
    sfx.unlock();
    P.slashCd = this.p.slashCd;
    P.slashT = 0;
    P.slashSide = -(P.slashSide || 1);
    const pl = this.s.player;
    const ang = Math.atan2(P.dirZ, P.dirX);
    this.slashMesh.position.set(pl.x, 0.9, pl.z);
    this.slashMesh.rotation.z = -ang; // rotation.x가 -π/2라서 평면 각도의 z가 뒤집힌다
    this.slashMesh.material.opacity = 1;
    sfx.slash();
    let hits = 0;
    for (const m of [...this.monsters]) {
      const dx = m.x - pl.x;
      const dz = m.z - pl.z;
      const d = Math.hypot(dx, dz);
      if (d > this.p.slashRange + m.def.r) continue;
      let da = Math.atan2(dz, dx) - ang;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > this.p.slashArc / 2 + 0.25) continue;
      m.kx += (dx / (d || 1)) * 3.2;
      m.kz += (dz / (d || 1)) * 3.2;
      this.fx.hit(m.x, m.z, m.def.color, ang);
      this.ui.float(m.x, 1.8, m.z, this.p.slashDmg, '#ffffff');
      this.hurtMonster(m, this.p.slashDmg, true);
      hits++;
    }
    if (hits) {
      sfx.hit(hits > 2);
      this.stop = Math.min(0.07, 0.035 + hits * 0.012);
      this.shake = Math.max(this.shake, 0.18 + hits * 0.05);
    }
  }

  roll() {
    const P = this.player;
    if (P.rollCd > 0) return;
    P.rollT = this.p.rollTime;
    P.rollCd = this.p.rollCd;
    sfx.roll();
    this.fx.dust(this.s.player.x, this.s.player.z);
  }

  nearest() {
    const pl = this.s.player;
    const c = [];
    for (const e of this.encs) {
      if (e.gone) continue;
      if (e.kind === 'hunt' && e.deer && !e.deer.taken && !e.done) c.push({ kind: 'deer', o: e, d: Math.hypot(e.deer.x - pl.x, e.deer.z - pl.z), r: 2.2 });
      if (e.kind === 'help' && e.state === 'trapped') c.push({ kind: 'trapped', o: e, d: Math.hypot(e.x - pl.x, e.z - pl.z), r: 2.6 });
    }
    for (const sh of this.shadows) c.push({ kind: 'shadow', o: sh, d: Math.hypot(sh.x - pl.x, sh.z - pl.z), r: 1.9 });
    for (const t of this.trees) c.push({ kind: 'tree', o: t, d: Math.hypot(t.x - pl.x, t.z - pl.z), r: 2.2 });
    return c.filter((x) => x.d <= x.r).sort((a, b) => a.d - b.d)[0] || null;
  }

  interact() {
    const n = this.nearest();
    if (!n) return;
    const s = this.s;
    if (n.kind === 'tree') {
      if (this.player.chopCd > 0) return;
      this.player.chopCd = 0.35;
      s.wood++;
      sfx.chop();
      this.fx.chop(n.o.x, n.o.z);
      n.o.wob = 0.25;
      this.ui.float(n.o.x, 3, n.o.z, '🪵+1', '#d9a066');
    } else if (n.kind === 'shadow') {
      this.scene.remove(n.o.mesh);
      this.shadows = this.shadows.filter((x) => x !== n.o);
      this.fx.purify(n.o.x, n.o.z);
      sfx.purify();
      this.addTilt('purify', '그림자를 정화해 정화 쪽으로');
      const e = n.o.cure;
      if (e && !e.done && e.state === 'sick') {
        e.cured++;
        e.seen = true;
        this.seen.add(e.id);
        this.ui.float(n.o.x, 2, n.o.z, `${e.cured}/${this.p.cureShadows}`, '#b59cf0');
        if (e.cured >= this.p.cureShadows) {
          e.state = 'arrived';
          e.mesh.rotation.z = 0;
          e.mesh.position.y = 0;
          e.mesh.userData.beam.visible = false;
          this.fx.ring(e.x, e.z, 0xb59cf0, 4, 0.7);
          this.offerJoin(e, METHOD.help, '"몸이 가벼워졌소… 그림자가 내 기운을 빨아먹고 있었구려. 은혜는 곁에서 갚겠소."');
        }
      }
    } else if (n.kind === 'deer') {
      const e = n.o;
      e.deer.taken = true;
      this.scene.remove(e.deer.mesh);
      s.player.hp = this.p.playerHp;
      for (const c of s.comps) if (!c.down) c.hp = COMPANION[c.branch].hp;
      const gain = this.p.trade ? this.p.stealWood : 2;
      s.wood += gain;
      this.fx.emit(16, { x: e.deer.x, z: e.deer.z, y: 0.6, color: 0xffd27a, speed: 3, up: 3, life: 0.6, size: 0.4 });
      sfx.wood();
      if (this.p.trade) s.avoided.push({ name: e.name, gang: false });
      this.resolve(e, METHOD.steal, '화내며 떠남', `사냥감을 가로챘다(체력 회복 · 🪵+${gain}). ${e.name}: "내 사냥감을! 두고 보자."${this.p.trade ? ' — 오늘 밤 앙갚음하러 온다' : ''}`);
      for (const m of this.monsters) if (m.enc === e) m.enc = null;
      e.state = 'leave';
      e.t = 0;
    } else if (n.kind === 'trapped') {
      if (this.player.chopCd > 0) return;
      const e = n.o;
      this.player.chopCd = 0.35;
      e.chops++;
      sfx.chop();
      this.fx.chop(e.x, e.z);
      this.ui.float(e.x, 2, e.z, `${e.chops}/${this.p.rescueChops}`, '#6fe08a');
      if (e.chops >= this.p.rescueChops) {
        this.scene.remove(e.log);
        e.state = 'follow';
        e.seen = true;
        this.seen.add(e.id);
        e.startDist = Math.max(this.p.lightR + 2, Math.hypot(e.x, e.z));
        e.mesh.rotation.z = 0;
        e.mesh.position.y = 0;
        e.mesh.userData.beam.visible = false;
        this.fx.ring(e.x, e.z, ENC.help.color, 4, 0.6);
        this.ui.toast(`${e.name}(${e.job.name})를 꺼냈다. 다리를 다쳐 느리다 — 화로까지 데려가자`, 3.5);
      }
    }
  }

  join(e, done, declined) {
    const s = this.s;
    const add = () => {
      const def = COMPANION[e.branch];
      s.comps.push({ id: `c-${e.id}`, name: e.name, job: e.job.id, jobName: e.job.name, branch: e.branch, hp: e.injured ? def.hp / 2 : def.hp, injured: !!e.injured, down: false, x: e.x, z: e.z, persona: e.persona?.name || '' });
      done();
      this.joinsTotal++;
      this.ev('join', { job: e.job.id, branch: e.branch, kind: e.kind });
      sfx.join(e.branch);
      this.fx.ring(e.x, e.z, BRANCH[e.branch].color, 4, 0.7);
      this.syncMeshes();
      this.checkBuild();
      this.ui.render();
    };
    if (s.comps.length < this.p.slots) { add(); return; }
    this.ui.swap(s.comps, (cid) => {
      s.comps = s.comps.filter((x) => x.id !== cid);
      sfx.farewell();
      add();
    }, () => declined?.());
  }

  checkBuild() {
    const s = this.s;
    for (const b of BRANCHES) {
      const n = s.comps.filter((c) => c.branch === b).length;
      if (n < 2 || s.builds.some((x) => x.branch === b)) continue;
      s.builds.push({ branch: b, day: s.day });
      this.ev('build', { branch: b });
      if (!this.buildsEver.includes(b)) this.buildsEver.push(b);
      this.syncMeshes();
      this.fx.pillar(0, 0, BRANCH[b].color, 30, 2.4);
      sfx.build(b);
      this.ui.banner(`${BRANCH[b].name} 빌드가 켜졌다`, `화로가 ${BRANCH[b].name}의 색으로 탄다`, BRANCH[b].css);
    }
  }

  placeFence() {
    const s = this.s;
    const m = this.mouse;
    if (Math.hypot(m.x - s.player.x, m.z - s.player.z) > 7) { sfx.deny(); this.ui.toast('너무 멀다(7m 안)', 1.2); return; }
    if (s.wood < this.p.fenceCost) { sfx.deny(); this.ui.toast(`🪵 나무가 모자라다(${this.p.fenceCost})`, 1.2); return; }
    if (Math.hypot(m.x, m.z) < 2) return;
    s.wood -= this.p.fenceCost;
    s.fences.push({ id: `f${s.nid++}`, x: m.x, z: m.z, rot: -Math.atan2(m.z, m.x) + Math.PI / 2, hp: this.p.fenceHp });
    this.syncMeshes();
    sfx.fence();
    this.fx.dust(m.x, m.z);
    this.addTilt('guard', '울타리를 세워 수호 쪽으로');
  }

  down(why) {
    if (this.over || this.paused) return;
    this.ev('down', { why });
    this.shake = 0.8;
    this.paused = true;
    this.ui.down(why);
  }

  // 그날 새벽부터 다시(같은 사람 · 같은 상황)
  restartDay() {
    const d = this.s.day;
    for (const m of this.monsters) this.scene.remove(m.mesh);
    this.monsters = [];
    for (const sh of this.shadows) this.scene.remove(sh.mesh);
    this.shadows = [];
    for (const e of this.encs) this.removeEnc(e, false);
    for (const mk of this.dirMarkers || []) this.scene.remove(mk);
    this.dirMarkers = [];
    this.spawnQueue = [];
    this.res = this.res.filter((r) => r.day !== d);
    this.restarts++;
    this.s = JSON.parse(this.dawnSnap);
    this.syncMeshes();
    this.startDay(d);
    this.paused = false;
    this.fx.ring(0, 0, 0xb59cf0, 20, 1.2);
    sfx.rewind(1);
    this.ui.rewindFx();
    this.ui.toast(`${d}일 새벽부터 다시 · 같은 사람들이 같은 사정에 처해 있다`, 3.5);
    this.ev('restart', { day: d });
  }

  finish(result) {
    if (this.over) return;
    this.over = true;
    this.paused = true;
    this.ev('end', { result });
    if (result === 'done') sfx.win();
    this.ui.result(result, this.summary(result));
  }

  summary(result) {
    const methods = new Set(this.res.map((r) => r.method).filter(Boolean));
    const kindsSeen = new Set([...this.seen].map((id) => id.split('-')[1]));
    return {
      result,
      day: this.s.day,
      kills: this.kills,
      joins: this.joinsTotal,
      buildsEver: [...this.buildsEver],
      restarts: this.restarts,
      minutes: Math.round(this.clock / 6) / 10,
      encounters: this.res,
      metrics: {
        '만난 NPC 수': this.seen.size,
        '만난 상황 종류': kindsSeen.size,
        '푼 방법 종류': methods.size,
        '구하지 못한 수': this.res.filter((r) => LOST.includes(r.outcome)).length,
      },
    };
  }

  // ───────── 갱신 ─────────
  update(dt) {
    this.fx.update(dt);
    if (this.paused) return;
    if (this.stop > 0) { this.stop -= dt; return; }
    this.clock += dt;
    const s = this.s;
    s.t += dt;
    if (s.phase === 'day' && s.t >= this.p.dayLen) this.toDusk();
    else if (s.phase === 'dusk' && s.t >= this.p.duskLen) this.toNight();
    else if (s.phase === 'night' && s.t >= this.p.nightLen) { this.dawn(); return; }
    if (this.paused) return;
    if (s.phase === 'night' && this.spawnQueue?.length) {
      while (this.spawnQueue.length && this.spawnQueue[0].at <= s.t) {
        const q = this.spawnQueue.shift();
        this.spawn(q.type, null, null, { a: q.a, camp: q.camp });
        if (q.type === 'bandit') this.ui.toast('피했던 도적이 무리를 끌고 왔다!', 2.5);
      }
    }
    this.updatePlayer(dt);
    this.updateEncs(dt);
    this.updateComps(dt);
    this.updateMonsters(dt);
    if (this.paused) return;
    if (Math.random() < dt * 9) this.fx.ember(0, 0, this.flameColor || 0xff8a2a);
    for (const sh of this.shadows) {
      sh.t += dt;
      if (sh.t > 0.5) { sh.t = 0; this.fx.emit(1, { x: sh.x, z: sh.z, y: 0.1, spread: 0.8, color: 0x7a5ad0, speed: 0.2, up: 1.2, gravity: -0.8, life: 1.2, size: 0.45, drag: 0.5 }); }
    }
    this.ui.frame();
  }

  updatePlayer(dt) {
    const P = this.player;
    const pl = this.s.player;
    P.slashCd = Math.max(0, P.slashCd - dt);
    P.rollCd = Math.max(0, P.rollCd - dt);
    P.chopCd = Math.max(0, P.chopCd - dt);
    P.hitT += dt;
    P.slashT += dt;
    this.ray.setFromCamera(this.ndc, this.camera);
    this.ray.ray.intersectPlane(this.plane, this.mouse);
    const ax = this.mouse.x - pl.x;
    const az = this.mouse.z - pl.z;
    const al = Math.hypot(ax, az) || 1;
    P.dirX = ax / al;
    P.dirZ = az / al;
    let mx = 0;
    let mz = 0;
    const k = this.keys;
    if (k.has('w') || k.has('arrowup')) mz -= 1;
    if (k.has('s') || k.has('arrowdown')) mz += 1;
    if (k.has('a') || k.has('arrowleft')) mx -= 1;
    if (k.has('d') || k.has('arrowright')) mx += 1;
    const ml = Math.hypot(mx, mz);
    let sp = this.p.playerSpeed;
    if (P.rollT > 0) {
      P.rollT -= dt;
      sp = this.p.rollSpeed;
      if (!ml) { mx = P.dirX; mz = P.dirZ; }
    }
    const l = Math.hypot(mx, mz);
    P.moving = l > 0;
    if (l) {
      pl.x = THREE.MathUtils.clamp(pl.x + (mx / l) * sp * dt, -this.p.mapHalf, this.p.mapHalf);
      pl.z = THREE.MathUtils.clamp(pl.z + (mz / l) * sp * dt, -this.p.mapHalf, this.p.mapHalf);
    }
    if (this.inLight(pl.x, pl.z) && P.hitT > 2) pl.hp = Math.min(this.p.playerHp, pl.hp + this.p.regenInLight * dt);
  }

  hurtPlayer(dmg) {
    const P = this.player;
    if (P.rollT > 0) return;
    this.s.player.hp -= dmg;
    P.hitT = 0;
    this.ui.hurt();
    sfx.hurt();
    this.shake = Math.max(this.shake, 0.35 + dmg / 40);
    this.fx.hit(this.s.player.x, this.s.player.z, 0xff4a4a);
    if (this.s.player.hp <= 0) { this.s.player.hp = 0; this.down('내가 쓰러졌다'); }
  }

  updateComps(dt) {
    const s = this.s;
    const night = s.phase === 'night' || s.phase === 'dusk';
    const purifiers = s.comps.filter((c) => c.branch === 'purify' && !c.down).length;
    if (purifiers && night) {
      const dot = COMPANION.purify.dot * purifiers * dt;
      for (const m of [...this.monsters]) if (this.inLight(m.x, m.z)) this.hurtMonster(m, dot, false);
      const heal = COMPANION.purify.heal * purifiers * dt;
      if (this.inLight(s.player.x, s.player.z)) s.player.hp = Math.min(this.p.playerHp, s.player.hp + heal);
      for (const c of s.comps) if (!c.down && this.inLight(c.x, c.z)) c.hp = Math.min(COMPANION[c.branch].hp, c.hp + heal);
    }
    s.comps.forEach((c, i) => {
      const def = COMPANION[c.branch];
      c.cd = Math.max(0, (c.cd || 0) - dt);
      if (c.down) return;
      let tx; let tz;
      const home = (i / Math.max(1, s.comps.length)) * Math.PI * 2;
      const foe = this.monsters.reduce((best, m) => {
        const d = Math.hypot(m.x - c.x, m.z - c.z);
        return d < (best?.d ?? Infinity) ? { m, d } : best;
      }, null);
      // 낮에는 나를 따라다니며 근처 싸움을 돕는다
      if (!night) {
        if (foe && foe.d < 8 && def.dmg) { tx = foe.m.x; tz = foe.m.z; } else {
          tx = s.player.x + Math.cos(home + this.clock * 0.3) * 2.6;
          tz = s.player.z + Math.sin(home + this.clock * 0.3) * 2.6;
        }
      } else if (c.branch === 'courage' && foe && Math.hypot(foe.m.x, foe.m.z) < def.chase + this.p.lightR) {
        tx = foe.m.x; tz = foe.m.z;
      } else if (c.branch === 'guard') {
        const hurt = s.fences.find((f) => f.hp < this.p.fenceHp && Math.hypot(f.x - c.x, f.z - c.z) < 8);
        if (foe && foe.d < def.chase) { tx = foe.m.x; tz = foe.m.z; } else if (hurt) {
          tx = hurt.x; tz = hurt.z;
          if (Math.hypot(hurt.x - c.x, hurt.z - c.z) < 1.8) hurt.hp = Math.min(this.p.fenceHp, hurt.hp + def.repair * dt);
        } else { tx = Math.cos(home) * 3; tz = Math.sin(home) * 3; }
      } else {
        tx = Math.cos(home + this.clock * 0.05) * 2.2;
        tz = Math.sin(home + this.clock * 0.05) * 2.2;
      }
      const dx = tx - c.x;
      const dz = tz - c.z;
      const d = Math.hypot(dx, dz);
      const atFoe = foe && tx === foe.m.x;
      const reach = atFoe ? (def.range || 1.5) : 0.3;
      c.moving = d > reach;
      if (d > reach) {
        const st = Math.min(d - reach, def.speed * (night ? 1 : 1.25) * dt);
        c.x += (dx / d) * st;
        c.z += (dz / d) * st;
        c.face = Math.atan2(dx, dz);
      } else if (atFoe && def.dmg && c.cd <= 0) {
        c.cd = def.cd;
        c.atkT = 0;
        this.fx.hit(foe.m.x, foe.m.z, BRANCH[c.branch].color);
        this.hurtMonster(foe.m, def.dmg, false);
      }
      c.atkT = (c.atkT ?? 9) + dt;
    });
  }

  hurtComp(c, dmg) {
    c.hp -= dmg;
    this.fx.hit(c.x, c.z, 0xff6a6a);
    if (c.hp > 0) return;
    if (c.injured) {
      this.s.comps = this.s.comps.filter((x) => x !== c);
      this.ui.toast(`✝ ${c.jobName} ${c.name}가 죽었다(부상 중에 또 쓰러짐)`, 3);
      this.ev('compDied', { job: c.job });
      sfx.farewell();
      this.syncMeshes();
      this.ui.render();
      return;
    }
    c.hp = 0;
    c.down = true;
    c.injured = true;
    this.ui.toast(`${c.jobName} ${c.name}가 쓰러졌다(부상)`, 2);
  }

  updateMonsters(dt) {
    const s = this.s;
    const pl = s.player;
    for (const m of [...this.monsters]) {
      if (this.paused) return;
      m.cd = Math.max(0, m.cd - dt);
      m.flash = Math.max(0, m.flash - dt);
      const aggro = m.type === 'bandit' && m.banditOf ? 30 : 6;
      let tgt;
      const e = m.enc;
      if (e && !e.gone && !e.dead && (e.state === 'fight' || e.state === 'danger' || e.state === 'follow')) {
        // 상황 속 마물: 그 사람을 노린다(가까이 온 나·동료에게는 돌아선다)
        if (m.circle != null && e.state === 'danger') {
          const a = m.circle + this.clock * 0.6;
          tgt = { kind: 'circle', x: e.x + Math.cos(a) * 2.4, z: e.z + Math.sin(a) * 2.4, r: 0 };
        } else tgt = { kind: 'enc', e, x: e.x, z: e.z, r: 0.4 };
      } else tgt = { kind: 'hearth', x: HEARTH.x, z: HEARTH.z, r: HEARTH.r };
      let best = Math.hypot(pl.x - m.x, pl.z - m.z);
      if (best < aggro) tgt = { kind: 'player', x: pl.x, z: pl.z, r: 0.4 };
      for (const c of s.comps) {
        if (c.down) continue;
        const d = Math.hypot(c.x - m.x, c.z - m.z);
        if (d < 4 && d < best) { best = d; tgt = { kind: 'comp', c, x: c.x, z: c.z, r: 0.4 }; }
      }
      const tdx = tgt.x - m.x;
      const tdz = tgt.z - m.z;
      const tl = Math.hypot(tdx, tdz) || 1;
      const fence = s.fences.find((f) => {
        const fx = f.x - m.x;
        const fz = f.z - m.z;
        const fd = Math.hypot(fx, fz);
        return fd < m.def.r + 1.4 && (fx * tdx + fz * tdz) / (fd * tl || 1) > 0.3 && fd < tl;
      });
      if (fence) tgt = { kind: 'fence', f: fence, x: fence.x, z: fence.z, r: 0.5 };
      const dx = tgt.x - m.x;
      const dz = tgt.z - m.z;
      const d = Math.hypot(dx, dz);
      const reach = tgt.kind === 'circle' ? 0.1 : tgt.r + m.def.r + 0.5;
      m.x += m.kx * dt * 8; m.z += m.kz * dt * 8;
      const kd = Math.exp(-12 * dt);
      m.kx *= kd; m.kz *= kd;
      if (d > reach) {
        const st = Math.min(d - reach, m.def.speed * dt);
        m.x += (dx / d) * st;
        m.z += (dz / d) * st;
        m.walk = true;
      } else if (m.cd <= 0 && tgt.kind !== 'circle') {
        m.walk = false;
        m.cd = m.def.cd;
        m.lunge = 0.15;
        if (tgt.kind === 'player') this.hurtPlayer(m.def.dmg);
        else if (tgt.kind === 'comp') this.hurtComp(tgt.c, m.def.dmg);
        else if (tgt.kind === 'enc') { if (tgt.e.kind === 'help' || (tgt.e.kind === 'hunt' && tgt.e.variant === 'boar')) this.hurtEnc(tgt.e, m.def.dmg); else this.fx.hit(tgt.e.x, tgt.e.z, 0xff8a6a); }
        else if (tgt.kind === 'fence') {
          tgt.f.hp -= m.def.dmg;
          this.fx.chop(tgt.f.x, tgt.f.z);
          if (tgt.f.hp <= 0) { s.fences = s.fences.filter((x) => x !== tgt.f); this.fx.dust(tgt.f.x, tgt.f.z); sfx.fence(); this.syncMeshes(); }
        } else {
          s.hearthHp -= m.def.dmg;
          this.ui.hearthHit();
          sfx.hearthHit();
          this.fx.emit(8, { x: 0, z: 0, y: 1, color: 0xffa040, speed: 4, up: 3, life: 0.5, size: 0.4 });
          if (s.hearthHp <= 0) { s.hearthHp = 0; this.down('화로가 꺼졌다'); }
        }
      } else m.walk = false;
      m.lunge = Math.max(0, (m.lunge || 0) - dt);
      m.bob += dt * (m.walk ? 14 : 3);
      const face = -Math.atan2(dz, dx) + Math.PI / 2;
      const lg = m.lunge > 0 ? Math.sin((m.lunge / 0.15) * Math.PI) * 0.5 : 0;
      m.mesh.position.set(m.x + Math.sin(face) * lg, m.walk ? Math.abs(Math.sin(m.bob)) * 0.12 : 0, m.z + Math.cos(face) * lg);
      m.mesh.rotation.y = face;
      m.mat.emissive.setHex(m.flash > 0 ? 0xffffff : 0x000000);
      m.mat.emissiveIntensity = m.flash > 0 ? 1.4 : 0;
    }
  }

  // ───────── 그리기 ─────────
  render(dt) {
    const s = this.s;
    const pl = s.player;
    const P = this.player;
    this.pMesh.position.set(pl.x, P.moving ? Math.abs(Math.sin(this.clock * 12)) * 0.08 : 0, pl.z);
    this.pMesh.rotation.y = -Math.atan2(P.dirZ, P.dirX) + Math.PI / 2;
    this.pMesh.rotation.z = P.rollT > 0 ? Math.sin((P.rollT / this.p.rollTime) * Math.PI) * 0.6 : 0;
    this.pMesh.userData.body.material.emissive?.setHex(P.hitT < 0.12 ? 0x661111 : P.rollT > 0 ? 0x223a66 : 0x000000);
    const sw = Math.min(1, P.slashT / 0.16);
    const side = P.slashSide || 1;
    this.sword.rotation.y = sw < 1 ? side * (1.3 - 2.6 * (1 - (1 - sw) ** 3)) : side * -0.3 + 0.6;
    this.aim.position.set(this.mouse.x, 0.04, this.mouse.z);
    this.slashMesh.material.opacity = Math.max(0, this.slashMesh.material.opacity - dt * 7);
    for (const c of s.comps) {
      const m = this.meshes.comps.get(c.id);
      if (!m) continue;
      const atk = (c.atkT ?? 9) < 0.18 ? Math.sin((c.atkT / 0.18) * Math.PI) * 0.4 : 0;
      m.position.set(c.x, c.down ? 0.4 : c.moving ? Math.abs(Math.sin(this.clock * 11 + c.x)) * 0.07 : 0, c.z);
      if (c.face != null) m.rotation.y = c.face;
      m.rotation.x = atk;
      m.rotation.z = c.down ? Math.PI / 2 : 0;
      m.userData.gem.rotation.y += dt * 2;
    }
    for (const e of this.encs) {
      if (e.gone) continue;
      const m = e.mesh;
      if (!e.dead && e.state !== 'trapped' && e.state !== 'sick') {
        const atk = (e.atkT ?? 9) < 0.2 ? Math.sin((e.atkT / 0.2) * Math.PI) * 0.4 : 0;
        e.atkT = (e.atkT ?? 9) + dt;
        m.position.set(e.x, (e.walk || e.state === 'leave') ? Math.abs(Math.sin(this.clock * 10)) * 0.07 : 0, e.z);
        m.rotation.y = e.face;
        m.rotation.x = atk;
      }
      const ic = m.userData.icon;
      ic.position.y = 3 + Math.sin(this.clock * 3 + e.x) * 0.15;
      const beam = m.userData.beam;
      beam.material.opacity = e.done ? 0 : e.state === 'danger' ? 0.25 + Math.sin(this.clock * 10) * 0.18 : 0.22 + Math.sin(this.clock * 2 + e.z) * 0.06;
      if (e.state === 'danger') ic.scale.setScalar(1.3 + Math.sin(this.clock * 10) * 0.2);
    }
    for (const t of this.trees) if (t.wob > 0) { t.wob = Math.max(0, t.wob - dt); t.mesh.rotation.z = Math.sin(t.wob * 60) * t.wob * 0.4; }
    for (const f of s.fences) { const m = this.meshes.fences.get(f.id); if (m) m.userData.mat.color.setHex(f.hp < this.p.fenceHp * 0.4 ? 0x5a3a22 : 0x8a6a42); }
    for (const mk of this.dirMarkers || []) mk.userData.beam.material.opacity = 0.25 + Math.sin(this.clock * 5) * 0.12;
    let f = 1;
    let dusk = 0;
    if (s.phase === 'day') f = Math.min(1, 0.3 + s.t / 6);
    else if (s.phase === 'dusk') { f = 1 - (s.t / this.p.duskLen) * 0.85; dusk = Math.sin((s.t / this.p.duskLen) * Math.PI); } else f = 0.15 - Math.min(0.15, s.t / 4) + (s.t > this.p.nightLen - 4 ? ((s.t - (this.p.nightLen - 4)) / 4) * 0.3 : 0);
    this.scene.background.copy(this.bgNight).lerp(this.bgDay, f).lerp(this.bgDusk, dusk * 0.6);
    this.scene.fog.color.copy(this.scene.background);
    this.scene.fog.near = 30 + 15 * f;
    this.scene.fog.far = 70 + 30 * f;
    this.hemi.intensity = 0.26 + 0.74 * f;
    this.sun.intensity = 0.1 + 1.5 * f;
    this.sun.color.setHex(0xffefd2).lerp(new THREE.Color(0xff8a50), dusk);
    this.moon.intensity = (1 - f) * 1.1;
    this.ground.material.color.copy(this.groundNight).lerp(this.groundDay, f);
    const hp = s.hearthHp / this.p.hearthHp;
    const fl = Math.sin(this.clock * 9) * 0.05 + Math.sin(this.clock * 23) * 0.03;
    this.flame.scale.set(0.5 + 0.5 * hp + fl, 0.5 + 0.6 * hp + fl * 2, 0.5 + 0.5 * hp + fl);
    this.flame2.scale.setScalar(0.5 + 0.5 * hp + fl);
    this.flame.rotation.y += dt * 1.5;
    this.hearthLight.intensity = (14 + 46 * (1 - f)) * (0.92 + fl * 1.5);
    this.glow.material.opacity = 0.05 + 0.12 * (1 - f);
    const k = this.camDist;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake * 0.6;
    this.camera.position.set(pl.x + (Math.random() - 0.5) * sh, 30 * k + (Math.random() - 0.5) * sh, pl.z + 21 * k);
    this.camera.lookAt(pl.x, 0, pl.z);
    this.renderer.render(this.scene, this.camera);
    this.ui.labels();
  }

  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, ok: v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05, nx: v.x, ny: v.y };
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
