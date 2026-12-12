import * as THREE from 'three';
import { BRANCHES, BRANCH, JOBS, VILLAGE_ONLY, NAMES, P26, MONSTER, COMPANION, rng, pick } from './content26.js';
import { UI26 } from './ui26.js';

// P26(gem P01 · 가설 H01): 운명 나무 되돌림 첫 판.
// 상태(this.s)는 새벽마다 통째로 새겨지고(스냅샷), 운명 나무로 그 새벽에 돌아간다.
// 돌아가면 그 뒤의 만남·마물은 새 씨앗으로 다시 정해진다. 에테론·보석·알게 된 것은 남는다.
const HEARTH = { x: 0, z: 0, r: 1.2 };
const VILLAGE = { x: 27, z: -24 };

export class Fate26 {
  constructor(container, protoId, proto, params, variant) {
    this.container = container;
    this.protoId = protoId;
    this.proto = proto;
    this.variant = variant || '';
    this.p = { ...P26, ...(proto.params26 || {}) };
    this.questions = proto.questions;
    this.startedAt = new Date().toISOString();
    this.clock = 0;
    this.log = [];
    this.paused = false;
    this.over = false;

    // 운명 밖(되돌려도 남음)
    this.gameSeed = 1 + Math.floor(Math.random() * 1e9);
    this.timelineSeed = this.gameSeed;
    this.eteron = 0;
    this.gems = [];
    this.known = {}; // 마을 사람 id → 직업을 앎(지식은 남는다)
    this.snapshots = {};
    this.repeatCount = {};
    this.metric = { rewinds: 0, distSum: 0, newBuild: 0 };
    this.compare = null; // 되돌리며 버린 미래에서 켜졌던 빌드
    this.kills = 0;
    this.joinsTotal = 0;
    this.buildsEver = [];

    // 그때그때(상태에 들지 않음)
    this.monsters = [];
    this.shadows = [];
    this.wanderers = [];
    this.meshes = { comps: new Map(), fences: new Map(), villagers: new Map() };
    this.player = { rollT: 0, rollCd: 0, slashCd: 0, hitT: 9, dirX: 0, dirZ: 1, chopCd: 0 };

    this.initScene();
    this.genWorld();
    this.ui = new UI26(this);
    this.s = this.freshState();
    this.syncMeshes();
    if (this.proto.scenario) {
      this.loadScenario();
    } else {
      this.startDay(1);
      this.commit();
      this.ui.toast('1일 · 화로 곁에서 새벽을 맞으면 그날이 운명에 새겨진다', 4);
    }
    this.ui.hint();

    this.last = performance.now();
    const loop = (now) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ───────── 상태 ─────────
  freshState() {
    return {
      day: 1, phase: 'day', t: 0,
      player: { x: 0, z: 3, hp: this.p.playerHp },
      wood: 4,
      fences: [],
      comps: [],
      villagers: this.village.map((v) => ({ id: v.id, talks: 0, lastTalk: 0, joined: false })),
      tilt: { courage: 0, guard: 0, purify: 0 },
      gain: { courage: 0, guard: 0, purify: 0 },
      bonusDone: false,
      noBuild: 0,
      builds: [],
      trials: [],
      hearthHp: this.p.hearthHp,
      history: {},
      nid: 1,
      dirs: [],
    };
  }

  // P01.2 장면판: 지난 6일을 미리 살아 둔 운명으로 7일 새벽에 시작한다.
  // 2일에 용기 빌드, 4일 밤 용기 시험으로 보석 하나. 3·5·6일에 사제·대장장이·검사를 보냈다. 칸은 넷 다 찼다.
  loadScenario() {
    const s = this.s;
    const J = (id) => JOBS.find((j) => j.id === id);
    const names = this.names;
    const nm = () => names.splice(Math.floor(Math.random() * names.length), 1)[0];
    const plan = {
      1: [['join', 'mason']],
      2: [['join', 'swordsman'], ['join', 'shieldbearer']],
      3: [['pass', 'priest', '보냄']],
      4: [['join', 'hunter']],
      5: [['pass', 'smith', '칸이 가득해 보냄']],
      6: [['pass', 'swordsman', '보냄']],
    };
    for (let d = 1; d <= 6; d++) {
      s.day = d;
      s.phase = 'day';
      s.t = 0;
      s.gain = { courage: 0, guard: 0, purify: 0 };
      s.history[d] ||= [];
      s.player.x = 0; s.player.z = 3;
      this.snapshots[d] = JSON.stringify(s);
      for (const [kind, jobId, why] of plan[d]) {
        const job = J(jobId);
        if (kind === 'pass') { this.line(`떠돌이 ${job.name}(${BRANCH[job.branch].name})를 ${why}`); continue; }
        const a = s.comps.length * 1.6;
        s.comps.push({ id: `pre${d}-${jobId}`, name: nm(), job: job.id, jobName: job.name, branch: job.branch, hp: COMPANION[job.branch].hp, injured: false, down: false, x: Math.cos(a) * 3, z: Math.sin(a) * 3 });
        this.line(`떠돌이 ${job.name} 합류(${BRANCH[job.branch].name})`);
        const n = s.comps.filter((c) => c.branch === job.branch).length;
        if (n >= 2 && !s.builds.some((b) => b.branch === job.branch)) {
          s.builds.push({ branch: job.branch, day: d });
          s.trials.push({ branch: job.branch, night: d + this.p.trialDelay, done: false });
          this.line(`◆ ${BRANCH[job.branch].name} 빌드가 켜짐 · 시험은 ${d + this.p.trialDelay}일 밤`);
          this.buildsEver.push(job.branch);
        }
      }
      // 밤: 마물을 베어 용기 쪽으로 기울었다
      s.tilt.courage += this.p.tiltDayCap;
      this.eteron += this.p.eteronPerNight;
      this.line(`밤을 버팀 · 💠+${this.p.eteronPerNight}`);
      const tr = s.trials.find((t) => t.night === d && !t.done);
      if (tr) {
        tr.done = true;
        this.gems.push(tr.branch);
        this.eteron += this.p.eteronPerGem;
        this.line(`★ ${BRANCH[tr.branch].gem}을 얻음 · 💠+${this.p.eteronPerGem}`);
      }
      if (!s.builds.length) s.noBuild++;
    }
    this.ev('scenario', { day: 7, eteron: this.eteron, gems: [...this.gems] });
    this.syncMeshes();
    this.startDay(7);
    this.commit();
    this.openTree(false, `7일 새벽 · 보석 ${this.gems.length}/${this.p.gemsToWin} · 남은 날 ${this.p.daysToWin - 6}일 · 시험은 빌드가 켜지고 2일 뒤 밤`);
  }

  line(text) {
    (this.s.history[this.s.day] ||= []).push(text);
  }

  ev(type, data = {}) {
    this.log.push({ t: Math.round(this.clock * 10) / 10, type, day: this.s?.day, ...data });
  }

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

  addTilt(b, why) {
    const s = this.s;
    if (s.gain[b] >= this.p.tiltDayCap) return;
    s.gain[b] += this.p.tiltStep;
    s.tilt[b] += this.p.tiltStep;
    this.ui.tiltFlash(b, why);
  }

  // 새벽에 상태를 새긴다(커밋)
  commit() {
    this.snapshots[this.s.day] = JSON.stringify(this.s);
    this.ev('commit');
  }

  committedDays() {
    return Object.keys(this.snapshots).map(Number).sort((a, b) => a - b);
  }

  rewindCost(d) {
    const days = this.committedDays();
    const lastDay = days[days.length - 1];
    if (d === lastDay) return 0; // 마지막 날은 무료(반복해도 0)
    const base = this.p.rewindPerDay * Math.max(1, this.s.day - d);
    return Math.round(base * this.p.repeatMult ** (this.repeatCount[d] || 0));
  }

  rewind(d) {
    const cost = this.rewindCost(d);
    if (!this.snapshots[d] || cost > this.eteron) return false;
    const from = this.s.day;
    const abandoned = new Set(this.s.builds.filter((b) => b.day >= d).map((b) => b.branch));
    this.eteron -= cost;
    this.repeatCount[d] = (this.repeatCount[d] || 0) + 1;
    this.metric.rewinds++;
    this.metric.distSum += from - d;
    if (this.forcedTree) this.metric.forced = (this.metric.forced || 0) + 1;
    for (const k of Object.keys(this.snapshots)) if (Number(k) > d) delete this.snapshots[k];
    this.clearRuntime();
    this.s = JSON.parse(this.snapshots[d]);
    this.timelineSeed = 1 + Math.floor(Math.random() * 1e9);
    // 빌드가 켜지기 전으로 돌아가면, 버린 미래의 빌드가 아닌 쪽으로 만남이 기운다(N10)
    if (abandoned.size) {
      for (const b of BRANCHES) if (!abandoned.has(b)) this.s.tilt[b] += this.p.beforeBuildBonus;
    }
    this.compare = { set: abandoned };
    this.ev('rewind', { from, to: d, cost, abandoned: [...abandoned] });
    this.syncMeshes();
    this.startDay(d);
    this.ui.toast(`${d}일 새벽으로 돌아왔다. 그 뒤의 만남과 마물은 새로 정해진다${abandoned.size ? ' · 운명이 다른 쪽으로 기운다' : ''}`, 4);
    return true;
  }

  clearRuntime() {
    for (const m of this.monsters) this.scene.remove(m.mesh);
    for (const sh of this.shadows) this.scene.remove(sh.mesh);
    for (const w of this.wanderers) this.scene.remove(w.mesh);
    this.monsters = [];
    this.shadows = [];
    this.wanderers = [];
    this.spawnQueue = [];
    for (const mk of this.dirMarkers || []) this.scene.remove(mk);
    this.dirMarkers = [];
  }

  // ───────── 세계 ─────────
  genWorld() {
    const r = rng(this.gameSeed);
    // 마을(확실하지만 느린 길): 사람은 판마다 정해지고 되돌려도 같다
    const pool = [...JOBS];
    const jobs = [];
    if (this.proto.scenario) {
      // 장면판: 마을에는 수호·정화·용기 한 명씩(목수·약초꾼·사냥꾼)과 농부·상인
      for (const id of ['carpenter', 'herbalist', 'hunter']) jobs.push(JOBS.find((j) => j.id === id));
      jobs.push(...VILLAGE_ONLY);
    } else {
      for (let i = 0; i < 4; i++) jobs.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
      jobs.push(pick(r, VILLAGE_ONLY));
    }
    const names = [...NAMES];
    this.village = jobs.map((job, i) => {
      const a = (i / jobs.length) * Math.PI * 2;
      const hx = VILLAGE.x + Math.cos(a) * 6;
      const hz = VILLAGE.z + Math.sin(a) * 6;
      return {
        id: `v${i}`, name: names.splice(Math.floor(r() * names.length), 1)[0], job,
        canJoin: !!job.branch, hx, hz, x: hx + Math.cos(a) * -1.8, z: hz + Math.sin(a) * -1.8,
      };
    });
    this.names = names;
    // 집
    for (const v of this.village) {
      const house = new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 3), new THREE.MeshStandardMaterial({ color: 0x6b5a48 }));
      house.position.set(v.hx, 1.1, v.hz);
      house.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.4, 4), new THREE.MeshStandardMaterial({ color: 0x4a3226 }));
      roof.position.set(v.hx, 2.9, v.hz);
      roof.rotation.y = Math.PI / 4;
      this.scene.add(house, roof);
      const mesh = this.person(0xc9c2b4);
      mesh.position.set(v.x, 0, v.z);
      this.scene.add(mesh);
      this.meshes.villagers.set(v.id, mesh);
    }
    // 나무(나무 자원). 화로와 마을 둘레는 비운다
    this.trees = [];
    const treeGeo = new THREE.ConeGeometry(1.1, 3, 6);
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.25, 0.8, 6);
    const leaf = new THREE.MeshStandardMaterial({ color: 0x2f5a35 });
    const bark = new THREE.MeshStandardMaterial({ color: 0x4a3a2a });
    let tries = 0;
    while (this.trees.length < 46 && tries++ < 2000) {
      const x = (r() * 2 - 1) * (this.p.mapHalf - 3);
      const z = (r() * 2 - 1) * (this.p.mapHalf - 3);
      if (Math.hypot(x, z) < this.p.lightR + 4) continue;
      if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 11) continue;
      if (this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3)) continue;
      const g = new THREE.Group();
      const c = new THREE.Mesh(treeGeo, leaf);
      c.position.y = 2.1;
      c.castShadow = true;
      const tr = new THREE.Mesh(trunkGeo, bark);
      tr.position.y = 0.4;
      g.add(c, tr);
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.trees.push({ x, z, mesh: g });
    }
  }

  person(color, h = 1.6) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, h, 10), new THREE.MeshStandardMaterial({ color }));
    body.position.y = h / 2;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe8d6bf }));
    head.position.y = h + 0.25;
    g.add(body, head);
    g.userData.body = body;
    return g;
  }

  initScene() {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    this.container.appendChild(r.domElement);
    this.canvas = r.domElement;
    const s = (this.scene = new THREE.Scene());
    this.bgDay = new THREE.Color(0x26304a);
    this.bgNight = new THREE.Color(0x05060c);
    s.background = this.bgDay.clone();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 300);
    this.camDist = 1;
    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x202018, 1);
    this.sun = new THREE.DirectionalLight(0xffefd2, 1.6);
    this.sun.position.set(20, 40, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.far = 140;
    s.add(this.hemi, this.sun);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(this.p.mapHalf * 2 + 30, this.p.mapHalf * 2 + 30), new THREE.MeshStandardMaterial({ color: 0x3d4a36, roughness: 1 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    s.add(this.ground);
    this.groundDay = new THREE.Color(0x3d4a36);
    this.groundNight = new THREE.Color(0x151b28);
    // 시험장 경계
    const edge = new THREE.Mesh(new THREE.RingGeometry(this.p.mapHalf * 1.414, this.p.mapHalf * 4, 4), new THREE.MeshBasicMaterial({ color: 0x05060a }));
    edge.rotation.x = -Math.PI / 2;
    edge.rotation.z = Math.PI / 4;
    edge.position.y = 0.01;
    s.add(edge);
    // 화로
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.6, 12), new THREE.MeshStandardMaterial({ color: 0x5a5550 }));
    base.position.y = 0.3;
    this.flameMat = new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff8a2a, emissiveIntensity: 1.6 });
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.6, 10), this.flameMat);
    this.flame.position.y = 1.4;
    this.hearthLight = new THREE.PointLight(0xffa040, 30, 30, 1.6);
    this.hearthLight.position.set(0, 2.5, 0);
    s.add(base, this.flame, this.hearthLight);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(this.p.lightR - 0.18, this.p.lightR, 72), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.55 }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    s.add(this.ring);
    // 나
    this.pMesh = this.person(0x4a7bd1, 1.7);
    s.add(this.pMesh);
    this.aim = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
    this.aim.rotation.x = -Math.PI / 2;
    this.aim.position.y = 0.04;
    s.add(this.aim);
    this.slashMesh = new THREE.Mesh(new THREE.RingGeometry(1.2, this.p.slashRange, 16, 1, -this.p.slashArc / 2, this.p.slashArc), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide }));
    this.slashMesh.rotation.x = -Math.PI / 2;
    this.slashMesh.position.y = 0.06;
    s.add(this.slashMesh);

    // 입력
    this.keys = new Set();
    this.ndc = new THREE.Vector2();
    this.mouse = new THREE.Vector3();
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.onKey = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (e.type === 'keyup') { this.keys.delete(k); return; }
      if (this.keys.has(k)) return;
      this.keys.add(k);
      if (this.paused || this.over) return;
      if (k === 'e') this.interact();
      if (k === 'f') this.placeFence();
      if (k === 't') this.openTree(false);
      if (k === 'shift') this.roll();
      if (k === 'n' && this.s.phase === 'day') { this.s.t = this.p.dayLen; this.ev('skipDay'); }
      if (k === 'escape') this.ui.menu();
    };
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', () => this.keys.clear());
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

  // 상태의 동료·울타리·마을 사람을 화면과 맞춘다(되돌린 뒤 등)
  syncMeshes() {
    const s = this.s;
    const ids = new Set(s.comps.map((c) => c.id));
    for (const [id, m] of this.meshes.comps) if (!ids.has(id)) { this.scene.remove(m); this.meshes.comps.delete(id); }
    for (const c of s.comps) {
      if (this.meshes.comps.has(c.id)) continue;
      const m = this.person(BRANCH[c.branch].color, 1.5);
      this.scene.add(m);
      this.meshes.comps.set(c.id, m);
    }
    const fids = new Set(s.fences.map((f) => f.id));
    for (const [id, m] of this.meshes.fences) if (!fids.has(id)) { this.scene.remove(m); this.meshes.fences.delete(id); }
    for (const f of s.fences) {
      if (this.meshes.fences.has(f.id)) continue;
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 0.35), new THREE.MeshStandardMaterial({ color: 0x8a6a42 }));
      m.position.set(f.x, 0.55, f.z);
      m.rotation.y = f.rot;
      m.castShadow = true;
      this.scene.add(m);
      this.meshes.fences.set(f.id, m);
    }
    for (const v of s.villagers) this.meshes.villagers.get(v.id).visible = !v.joined;
    this.updateFlame();
  }

  updateFlame() {
    const last = this.s.builds[this.s.builds.length - 1];
    const col = last ? BRANCH[last.branch].color : 0xff8a2a;
    this.flameMat.color.set(last ? col : 0xffb347);
    this.flameMat.emissive.set(col);
    this.hearthLight.color.set(last ? col : 0xffa040);
    this.ring.material.color.set(last ? col : 0xffb347);
  }

  // ───────── 하루 ─────────
  startDay(d) {
    const s = this.s;
    s.day = d;
    s.phase = 'day';
    s.t = 0;
    s.gain = { courage: 0, guard: 0, purify: 0 };
    s.history[d] ||= [];
    const r = rng(this.timelineSeed + d * 7919);
    const n = d === 1 ? 1 : this.p.wanderersPerDay[r() < this.p.secondWanderer ? 1 : 0];
    const sh = this.shares();
    for (let i = 0; i < n; i++) {
      const x = r();
      const branch = x < sh.courage ? 'courage' : x < sh.courage + sh.guard ? 'guard' : 'purify';
      const jobs = JOBS.filter((j) => j.branch === branch);
      const job = pick(r, jobs);
      let px; let pz;
      for (let k = 0; k < 30; k++) {
        const a = r() * Math.PI * 2;
        const dist = 16 + r() * 20;
        px = Math.cos(a) * dist;
        pz = Math.sin(a) * dist;
        if (Math.hypot(px - VILLAGE.x, pz - VILLAGE.z) > 12) break;
      }
      const name = pick(r, this.names);
      const mesh = this.person(0x9fa6b2, 1.55);
      mesh.position.set(px, 0, pz);
      this.scene.add(mesh);
      this.wanderers.push({ id: `w${d}-${i}-${this.timelineSeed % 1000}`, name, job, branch, x: px, z: pz, mesh, met: false });
    }
    this.ev('day', { wanderers: this.wanderers.map((w) => w.job.name), shares: sh });
    this.ui.render();
  }

  toDusk() {
    const s = this.s;
    s.phase = 'dusk';
    s.t = 0;
    for (const w of this.wanderers) this.scene.remove(w.mesh);
    if (this.wanderers.some((w) => !w.met)) this.ui.toast('떠돌이들이 어둠을 피해 떠났다', 2.5);
    this.wanderers = [];
    for (const sh of this.shadows) this.scene.remove(sh.mesh);
    this.shadows = [];
    const r = rng(this.timelineSeed + s.day * 104729);
    const nd = s.day >= this.p.twoDirsFromDay ? 2 : 1;
    const base = r() * Math.PI * 2;
    s.dirs = [];
    for (let i = 0; i < nd; i++) s.dirs.push(base + i * (Math.PI * (0.6 + r() * 0.8)));
    this.dirMarkers = s.dirs.map((a) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(1.2, 3, 4), new THREE.MeshBasicMaterial({ color: 0xff4a4a }));
      m.position.set(Math.cos(a) * (this.p.mapHalf - 3), 1.5, Math.sin(a) * (this.p.mapHalf - 3));
      m.rotation.x = Math.PI;
      this.scene.add(m);
      return m;
    });
    const trial = this.trialTonight();
    this.ui.toast(trial ? `해질녘 · 오늘 밤은 ${BRANCH[trial.branch].name}의 시험이다. 새벽까지 버텨라` : `해질녘 · ${nd === 1 ? '한 곳' : '두 곳'}에서 무리가 온다(붉은 표시)`, 3.5);
  }

  trialTonight() {
    return this.s.trials.find((t) => t.night === this.s.day && !t.done);
  }

  toNight() {
    const s = this.s;
    s.phase = 'night';
    s.t = 0;
    const r = rng(this.timelineSeed + s.day * 15485863);
    const trial = this.trialTonight();
    let n = this.p.packBase + this.p.packPerDay * (s.day - 1);
    if (trial) n = Math.round(n * this.p.trialMult);
    this.spawnQueue = [];
    for (let i = 0; i < n; i++) {
      const type = s.day >= this.p.goblinFromDay && r() < 0.4 ? 'goblin' : 'wolf';
      const a = s.dirs[i % s.dirs.length] + (r() - 0.5) * 0.35;
      this.spawnQueue.push({ at: (i / n) * this.p.spawnSpread, type, a });
    }
    if (trial) this.spawnQueue.push({ at: 3, type: 'brute', a: s.dirs[0] });
    this.ev('night', { count: n, trial: trial?.branch });
  }

  spawn(type, a) {
    const def = MONSTER[type];
    const g = new THREE.Group();
    const geo = type === 'goblin' ? new THREE.ConeGeometry(0.5, 1.3, 6) : new THREE.BoxGeometry(def.r * 2, def.r * 1.6, def.r * 2.6);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: def.color, emissive: 0x000000 }));
    mesh.position.y = type === 'goblin' ? 0.65 : def.r * 0.8;
    mesh.castShadow = true;
    g.add(mesh);
    const d = this.p.mapHalf - 3;
    g.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    this.scene.add(g);
    this.monsters.push({ type, def, hp: def.hp, x: g.position.x, z: g.position.z, cd: 0, mesh: g, body: mesh, flash: 0 });
  }

  dawn() {
    const s = this.s;
    for (const m of this.monsters) this.scene.remove(m.mesh);
    this.monsters = [];
    for (const mk of this.dirMarkers || []) this.scene.remove(mk);
    this.dirMarkers = [];
    this.eteron += this.p.eteronPerNight;
    this.line(`밤을 버팀 · 💠+${this.p.eteronPerNight}`);
    const trial = this.trialTonight();
    if (trial) {
      trial.done = true;
      if (!this.gems.includes(trial.branch)) {
        this.gems.push(trial.branch);
        this.eteron += this.p.eteronPerGem;
        this.line(`★ ${BRANCH[trial.branch].gem}을 얻음 · 💠+${this.p.eteronPerGem}`);
        this.ev('gem', { branch: trial.branch });
        this.ui.toast(`★ ${BRANCH[trial.branch].gem}! (${this.gems.length}/${this.p.gemsToWin})`, 4);
      } else {
        this.line(`${BRANCH[trial.branch].name} 시험을 다시 버팀(이미 가진 보석)`);
      }
    }
    if (this.gems.length >= this.p.gemsToWin) { this.finish('win'); return; }
    if (s.day >= this.p.daysToWin) {
      this.ev('timeup');
      this.openTree(true, `${this.p.daysToWin}일이 지났다 · 보석 ${this.gems.length}/${this.p.gemsToWin}`);
      return;
    }
    // 동료: 쓰러졌던 동료는 반만 낫고 '부상'이 남는다(다시 쓰러지면 죽음)
    for (const c of s.comps) if (c.down) { c.down = false; c.hp = COMPANION[c.branch].hp / 2; }
    s.hearthHp = this.p.hearthHp;
    if (!s.builds.length) {
      s.noBuild++;
      if (s.noBuild >= this.p.noBuildDays && !s.bonusDone && s.comps.length) {
        s.bonusDone = true;
        for (const b of new Set(s.comps.map((c) => c.branch))) s.tilt[b] += this.p.noBuildBonus;
        this.line('빌드가 없어 가진 동료의 갈래로 만남이 기움');
      }
    }
    const inLight = this.inLight(s.player.x, s.player.z);
    const d = s.day + 1;
    this.startDay(d);
    if (inLight) {
      this.commit();
      this.ui.toast(`${d}일 새벽 · 운명에 새겼다`, 2.5);
    } else {
      this.line('화로 곁에서 새벽을 맞지 못해 새겨지지 않음');
      this.ui.toast(`${d}일 새벽 · 화로 곁이 아니라 이날은 새겨지지 않았다`, 3.5);
    }
  }

  inLight(x, z) { return Math.hypot(x - HEARTH.x, z - HEARTH.z) <= this.p.lightR; }

  // ───────── 행동 ─────────
  slash() {
    const P = this.player;
    if (P.slashCd > 0 || this.over) return;
    P.slashCd = this.p.slashCd;
    const pl = this.s.player;
    const ang = Math.atan2(P.dirZ, P.dirX);
    this.slashMesh.position.set(pl.x, 0.06, pl.z);
    this.slashMesh.rotation.z = ang;
    this.slashMesh.material.opacity = 0.7;
    for (const m of [...this.monsters]) {
      const dx = m.x - pl.x;
      const dz = m.z - pl.z;
      const d = Math.hypot(dx, dz);
      if (d > this.p.slashRange + m.def.r) continue;
      let da = Math.atan2(dz, dx) - ang;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > this.p.slashArc / 2 + 0.25) continue;
      this.hurtMonster(m, this.p.slashDmg, true);
    }
  }

  hurtMonster(m, dmg, byMe) {
    m.hp -= dmg;
    if (dmg >= 2) m.flash = 0.12;
    if (m.hp > 0) return;
    this.scene.remove(m.mesh);
    this.monsters = this.monsters.filter((o) => o !== m);
    this.kills++;
    if (byMe) this.addTilt('courage', '마물을 베어 용기 쪽으로');
    if (m.type !== 'brute') {
      // 언데드가 아닌 마물은 그림자를 남긴다(N04). 정화하면 정화 쪽으로 기운다
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.7, 16), new THREE.MeshBasicMaterial({ color: 0x2a1840, transparent: true, opacity: 0.85 }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(m.x, 0.05, m.z);
      this.scene.add(mesh);
      this.shadows.push({ x: m.x, z: m.z, mesh });
    }
  }

  roll() {
    const P = this.player;
    if (P.rollCd > 0) return;
    P.rollT = this.p.rollTime;
    P.rollCd = this.p.rollCd;
  }

  nearest() {
    const pl = this.s.player;
    const c = [];
    for (const w of this.wanderers) c.push({ kind: 'wanderer', o: w, d: Math.hypot(w.x - pl.x, w.z - pl.z), r: 2.6 });
    if (this.s.phase !== 'night') {
      for (const v of this.village) {
        const st = this.s.villagers.find((x) => x.id === v.id);
        if (!st.joined) c.push({ kind: 'villager', o: v, st, d: Math.hypot(v.x - pl.x, v.z - pl.z), r: 2.6 });
      }
    }
    for (const sh of this.shadows) c.push({ kind: 'shadow', o: sh, d: Math.hypot(sh.x - pl.x, sh.z - pl.z), r: 1.9 });
    for (const t of this.trees) c.push({ kind: 'tree', o: t, d: Math.hypot(t.x - pl.x, t.z - pl.z), r: 2.2 });
    if (this.inLight(pl.x, pl.z) && Math.hypot(pl.x, pl.z) < 3) c.push({ kind: 'hearth', d: Math.hypot(pl.x, pl.z), r: 3 });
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
      this.ui.toast('🪵 +1', 0.6);
    } else if (n.kind === 'shadow') {
      this.scene.remove(n.o.mesh);
      this.shadows = this.shadows.filter((x) => x !== n.o);
      this.addTilt('purify', '그림자를 정화해 정화 쪽으로');
      this.ui.toast('그림자를 정화했다', 1);
    } else if (n.kind === 'hearth') {
      this.openTree(false);
    } else if (n.kind === 'wanderer') {
      n.o.met = true;
      this.ui.meet({
        who: `떠돌이 ${n.o.name}`, job: n.o.job, branch: n.o.branch,
        text: '불빛을 보고 왔다. 함께 밤을 버티겠다고 한다.',
        onYes: () => this.join({ id: n.o.id, name: n.o.name, job: n.o.job, from: '떠돌이' }, () => {
          this.scene.remove(n.o.mesh);
          this.wanderers = this.wanderers.filter((w) => w !== n.o);
        }),
      });
    } else if (n.kind === 'villager') {
      const v = n.o;
      const st = n.st;
      this.known[v.id] = true;
      if (st.lastTalk === s.day) {
        if (v.canJoin && st.talks >= this.p.villageTalksToJoin) this.askVillager(v, st);
        else this.ui.toast(`${v.name}: "오늘은 일이 많아서요. 내일 또 와요." (마음 ${st.talks}/${this.p.villageTalksToJoin})`, 2.5);
        return;
      }
      st.talks++;
      st.lastTalk = s.day;
      this.ev('talk', { v: v.id, talks: st.talks });
      if (!v.canJoin) {
        this.ui.toast(`${v.name}(${v.job.name}): "밭을 두고 떠날 순 없지요." 동료가 될 수 없는 직업이다`, 3);
        return;
      }
      if (st.talks < this.p.villageTalksToJoin) {
        this.line(`마을 ${v.job.name} ${v.name}와 이야기함(마음 ${st.talks}/${this.p.villageTalksToJoin})`);
        this.ui.toast(`${v.name}(${v.job.name} · ${BRANCH[v.job.branch].name}): 마음이 조금 열렸다 (${st.talks}/${this.p.villageTalksToJoin})`, 3);
        return;
      }
      this.askVillager(v, st);
    }
  }

  askVillager(v, st) {
    this.ui.meet({
      who: `마을 ${v.name}`, job: v.job, branch: v.job.branch,
      text: '마음을 열었다. 화로로 함께 가자고 하면 따라오겠다고 한다.',
      onYes: () => this.join({ id: v.id, name: v.name, job: v.job, from: '마을' }, () => {
        st.joined = true;
        this.meshes.villagers.get(v.id).visible = false;
      }),
    });
  }

  join(who, done) {
    const s = this.s;
    const add = () => {
      const def = COMPANION[who.job.branch];
      s.comps.push({ id: who.id, name: who.name, job: who.job.id, jobName: who.job.name, branch: who.job.branch, hp: def.hp, injured: false, down: false, x: s.player.x + 1, z: s.player.z + 1 });
      done();
      this.joinsTotal++;
      this.line(`${who.from} ${who.job.name} ${who.name} 합류(${BRANCH[who.job.branch].name})`);
      this.ev('join', { job: who.job.id, branch: who.job.branch, from: who.from });
      this.syncMeshes();
      this.checkBuild();
      this.ui.render();
    };
    if (s.comps.length < this.p.slots) { add(); return; }
    this.ui.swap(s.comps, (cid) => {
      const c = s.comps.find((x) => x.id === cid);
      s.comps = s.comps.filter((x) => x.id !== cid);
      this.line(`${c.jobName} ${c.name}를 떠나보냄`);
      add();
    });
  }

  checkBuild() {
    const s = this.s;
    for (const b of BRANCHES) {
      const n = s.comps.filter((c) => c.branch === b).length;
      if (n < 2 || s.builds.some((x) => x.branch === b)) continue;
      s.builds.push({ branch: b, day: s.day });
      const pend = s.trials.filter((t) => !t.done).map((t) => t.night);
      const night = Math.max(s.day + this.p.trialDelay, ...pend.map((x) => x + this.p.trialDelay));
      s.trials.push({ branch: b, night, done: false });
      this.line(`◆ ${BRANCH[b].name} 빌드가 켜짐 · 시험은 ${night}일 밤`);
      this.ev('build', { branch: b });
      if (!this.buildsEver.includes(b)) this.buildsEver.push(b);
      if (this.compare && !this.compare.set.has(b)) {
        this.metric.newBuild++;
        this.compare.set.add(b);
        this.ev('newBuildAfterRewind', { branch: b });
      }
      this.updateFlame();
      this.ui.banner(`${BRANCH[b].name} 빌드가 켜졌다`, `화로가 ${BRANCH[b].name}의 색으로 탄다 · ${night}일 밤에 ${BRANCH[b].name}의 시험이 온다`, BRANCH[b].css);
    }
  }

  placeFence() {
    const s = this.s;
    const m = this.mouse;
    if (Math.hypot(m.x - s.player.x, m.z - s.player.z) > 7) { this.ui.toast('너무 멀다(7m 안)', 1.2); return; }
    if (s.wood < this.p.fenceCost) { this.ui.toast(`🪵 나무가 모자라다(${this.p.fenceCost})`, 1.2); return; }
    if (Math.hypot(m.x, m.z) < 2) return;
    s.wood -= this.p.fenceCost;
    const rot = -Math.atan2(m.z, m.x) + Math.PI / 2;
    s.fences.push({ id: `f${s.nid++}`, x: m.x, z: m.z, rot, hp: this.p.fenceHp });
    this.syncMeshes();
    this.addTilt('guard', '울타리를 세워 수호 쪽으로');
  }

  openTree(forced, title) {
    if (!forced && !this.inLight(this.s.player.x, this.s.player.z)) { this.ui.toast('운명 나무는 화로 곁에서 연다(T)', 1.5); return; }
    this.paused = true;
    this.forcedTree = forced;
    this.ui.tree(forced, title);
  }

  down(why) {
    if (this.over || this.paused) return;
    this.ev('down', { why });
    this.line(why);
    this.openTree(true, why);
  }

  finish(result) {
    if (this.over) return;
    this.over = true;
    this.paused = true;
    this.ev('end', { result });
    this.ui.result(result, this.summary(result));
  }

  summary(result) {
    const m = this.metric;
    return {
      result,
      day: this.s.day,
      gems: [...this.gems],
      eteron: this.eteron,
      kills: this.kills,
      joins: this.joinsTotal,
      buildsEver: [...this.buildsEver],
      minutes: Math.round(this.clock / 6) / 10,
      forcedRewinds: m.forced || 0,
      rewindLog: this.log.filter((e) => e.type === 'rewind').map((e) => `${e.from}→${e.to}일(💠${e.cost})`),
      metrics: {
        '되돌림 횟수': m.rewinds,
        '되돌린 거리': m.rewinds ? Math.round((m.distSum / m.rewinds) * 10) / 10 : 0,
        '되돌린 뒤 다른 빌드': m.newBuild,
      },
    };
  }

  // ───────── 갱신 ─────────
  update(dt) {
    if (this.paused) return;
    this.clock += dt;
    const s = this.s;
    s.t += dt;
    if (s.phase === 'day' && s.t >= this.p.dayLen) this.toDusk();
    else if (s.phase === 'dusk' && s.t >= this.p.duskLen) this.toNight();
    else if (s.phase === 'night' && s.t >= this.p.nightLen) { this.dawn(); return; }
    if (this.paused) return;

    // 밤 무리
    if (s.phase === 'night' && this.spawnQueue?.length) {
      while (this.spawnQueue.length && this.spawnQueue[0].at <= s.t) {
        const q = this.spawnQueue.shift();
        this.spawn(q.type, q.a);
      }
    }

    this.updatePlayer(dt);
    this.updateComps(dt);
    this.updateMonsters(dt);
    if (this.paused) return;
    this.ui.frame();
  }

  updatePlayer(dt) {
    const P = this.player;
    const pl = this.s.player;
    P.slashCd = Math.max(0, P.slashCd - dt);
    P.rollCd = Math.max(0, P.rollCd - dt);
    P.chopCd = Math.max(0, P.chopCd - dt);
    P.hitT += dt;
    // 마우스 지면 좌표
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
    if (l) {
      pl.x = THREE.MathUtils.clamp(pl.x + (mx / l) * sp * dt, -this.p.mapHalf, this.p.mapHalf);
      pl.z = THREE.MathUtils.clamp(pl.z + (mz / l) * sp * dt, -this.p.mapHalf, this.p.mapHalf);
    }
    // 불빛 안에서만 회복(N01)
    if (this.inLight(pl.x, pl.z) && P.hitT > 2) pl.hp = Math.min(this.p.playerHp, pl.hp + this.p.regenInLight * dt);
  }

  hurtPlayer(dmg) {
    const P = this.player;
    if (P.rollT > 0) return;
    this.s.player.hp -= dmg;
    P.hitT = 0;
    this.ui.hurt();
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
      let tx;
      let tz;
      const home = (i / Math.max(1, s.comps.length)) * Math.PI * 2;
      const foe = this.monsters.reduce((best, m) => {
        const d = Math.hypot(m.x - c.x, m.z - c.z);
        return d < (best?.d ?? Infinity) ? { m, d } : best;
      }, null);
      if (night && c.branch === 'courage' && foe && Math.hypot(foe.m.x, foe.m.z) < def.chase + this.p.lightR) {
        tx = foe.m.x; tz = foe.m.z;
      } else if (night && c.branch === 'guard') {
        const hurt = s.fences.find((f) => f.hp < this.p.fenceHp && Math.hypot(f.x - c.x, f.z - c.z) < 8);
        if (foe && foe.d < def.chase) { tx = foe.m.x; tz = foe.m.z; } else if (hurt) {
          tx = hurt.x; tz = hurt.z;
          if (Math.hypot(hurt.x - c.x, hurt.z - c.z) < 1.8) hurt.hp = Math.min(this.p.fenceHp, hurt.hp + def.repair * dt);
        } else { tx = Math.cos(home) * 3; tz = Math.sin(home) * 3; }
      } else {
        const rad = night ? 2.2 : 4;
        tx = Math.cos(home + this.clock * 0.05) * rad;
        tz = Math.sin(home + this.clock * 0.05) * rad;
      }
      const dx = tx - c.x;
      const dz = tz - c.z;
      const d = Math.hypot(dx, dz);
      const reach = foe && tx === foe.m.x ? (def.range || 1.5) : 0.3;
      if (d > reach) {
        const st = Math.min(d - reach, def.speed * dt);
        c.x += (dx / d) * st;
        c.z += (dz / d) * st;
      } else if (foe && tx === foe.m.x && def.dmg && c.cd <= 0) {
        c.cd = def.cd;
        this.hurtMonster(foe.m, def.dmg, false);
      }
    });
  }

  hurtComp(c, dmg) {
    c.hp -= dmg;
    if (c.hp > 0) return;
    if (c.injured) {
      this.s.comps = this.s.comps.filter((x) => x !== c);
      this.line(`${c.jobName} ${c.name}가 다시 쓰러져 죽음`);
      this.ui.toast(`✝ ${c.jobName} ${c.name}가 죽었다(부상 중에 또 쓰러짐)`, 3);
      this.ev('compDied', { job: c.job });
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
      const aggro = m.type === 'brute' ? 4 : 6;
      let tgt = { kind: 'hearth', x: HEARTH.x, z: HEARTH.z, r: HEARTH.r };
      let best = Math.hypot(pl.x - m.x, pl.z - m.z);
      if (best < aggro) tgt = { kind: 'player', x: pl.x, z: pl.z, r: 0.4 };
      for (const c of s.comps) {
        if (c.down) continue;
        const d = Math.hypot(c.x - m.x, c.z - m.z);
        if (d < aggro && d < best) { best = d; tgt = { kind: 'comp', c, x: c.x, z: c.z, r: 0.4 }; }
      }
      // 앞을 막은 울타리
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
      const reach = tgt.r + m.def.r + 0.5;
      if (d > reach) {
        const st = Math.min(d - reach, m.def.speed * dt);
        m.x += (dx / d) * st;
        m.z += (dz / d) * st;
      } else if (m.cd <= 0) {
        m.cd = m.def.cd;
        if (tgt.kind === 'player') this.hurtPlayer(m.def.dmg);
        else if (tgt.kind === 'comp') this.hurtComp(tgt.c, m.def.dmg);
        else if (tgt.kind === 'fence') {
          tgt.f.hp -= m.def.dmg;
          if (tgt.f.hp <= 0) { s.fences = s.fences.filter((x) => x !== tgt.f); this.syncMeshes(); }
        } else {
          s.hearthHp -= m.def.dmg;
          this.ui.hearthHit();
          if (s.hearthHp <= 0) { s.hearthHp = 0; this.down('화로가 꺼졌다'); }
        }
      }
      m.mesh.position.set(m.x, 0, m.z);
      m.mesh.rotation.y = -Math.atan2(dz, dx) + Math.PI / 2;
      m.body.material.emissive.setHex(m.flash > 0 ? 0xffffff : 0x000000);
    }
  }

  // ───────── 그리기 ─────────
  render() {
    const s = this.s;
    const pl = s.player;
    this.pMesh.position.set(pl.x, 0, pl.z);
    this.pMesh.rotation.y = -Math.atan2(this.player.dirZ, this.player.dirX) + Math.PI / 2;
    this.pMesh.userData.body.material.emissive?.setHex(this.player.rollT > 0 ? 0x335599 : 0x000000);
    this.aim.position.set(this.mouse.x, 0.04, this.mouse.z);
    this.slashMesh.material.opacity = Math.max(0, this.slashMesh.material.opacity - 0.08);
    for (const c of s.comps) {
      const m = this.meshes.comps.get(c.id);
      if (!m) continue;
      m.position.set(c.x, 0, c.z);
      m.rotation.z = c.down ? Math.PI / 2 : 0;
      m.position.y = c.down ? 0.4 : 0;
    }
    for (const f of s.fences) {
      const m = this.meshes.fences.get(f.id);
      if (m) m.material.color.setHex(f.hp < this.p.fenceHp * 0.4 ? 0x5a3a22 : 0x8a6a42);
    }
    const night = s.phase === 'night';
    for (const v of this.village) this.meshes.villagers.get(v.id).visible = !night && !s.villagers.find((x) => x.id === v.id).joined;
    // 낮밤
    let f = 1;
    if (s.phase === 'day') f = Math.min(1, 0.3 + s.t / 6);
    else if (s.phase === 'dusk') f = 1 - s.t / this.p.duskLen * 0.85;
    else f = 0.15 - Math.min(0.15, s.t / 4) + (s.t > this.p.nightLen - 4 ? (s.t - (this.p.nightLen - 4)) / 4 * 0.3 : 0);
    this.scene.background.copy(this.bgNight).lerp(this.bgDay, f);
    this.hemi.intensity = 0.18 + 0.82 * f;
    this.sun.intensity = 0.15 + 1.45 * f;
    this.ground.material.color.copy(this.groundNight).lerp(this.groundDay, f);
    this.flame.scale.setScalar(0.4 + 0.6 * (s.hearthHp / this.p.hearthHp) + Math.sin(this.clock * 9) * 0.04);
    this.hearthLight.intensity = 10 + 40 * (1 - f);
    // 카메라
    const k = this.camDist;
    this.camera.position.set(pl.x, 30 * k, pl.z + 21 * k);
    this.camera.lookAt(pl.x, 0, pl.z);
    this.renderer.render(this.scene, this.camera);
    this.ui.labels();
  }

  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, ok: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
