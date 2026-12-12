import * as THREE from 'three';
import { BRANCHES, BRANCH, JOBS, VILLAGE_ONLY, NAMES, MONSTER, COMPANION, rng, pick } from '../v26/content26.js';
import { P27 } from './content27.js';
import { UI27 } from './ui27.js';
import { Fx } from './fx27.js';
import * as sfx from './sfx27.js';

// P27(가설 H01 개정안): 가지 뻗는 운명 나무.
// 노드 = 하루의 기록. 새벽마다(화로 곁이 아니어도) 노드가 생기고, 그날 새벽 상태(스냅샷)와 그날 있었던 일을 담는다.
// 어느 노드로든 돌아갈 수 있다(버린 가지 포함). 비용은 지금 노드에서 목표 노드까지 나무 위로 옮겨 가는 노드 수에 비례.
// 돌아가면 그 노드의 날을 새로 산다: 끝난 날이면 옆에 새 가지가 뻗고, 끝나지 않은 날이면 그 노드를 다시 쓴다.
const HEARTH = { x: 0, z: 0, r: 1.2 };
const VILLAGE = { x: 27, z: -24 };

export class Fate27 {
  constructor(container, protoId, proto, params, variant) {
    this.container = container;
    this.protoId = protoId;
    this.proto = proto;
    this.variant = variant || '';
    this.p = { ...P27, ...(proto.params27 || {}) };
    this.questions = proto.questions;
    this.startedAt = new Date().toISOString();
    this.clock = 0;
    this.log = [];
    this.paused = false;
    this.over = false;
    this.stop = 0; // 타격 멈춤
    this.shake = 0;

    // 운명 밖(되돌려도 남음)
    this.gameSeed = 1 + Math.floor(Math.random() * 1e9);
    this.timelineSeed = this.gameSeed;
    this.eteron = 0;
    this.gems = [];
    this.known = {};
    this.nodes = [];
    this.cur = 0;
    this.repeatCount = {};
    this.metric = { rewinds: 0, hopSum: 0, newBuild: 0, cross: 0 };
    this.compare = null;
    this.kills = 0;
    this.joinsTotal = 0;
    this.buildsEver = [];

    this.monsters = [];
    this.shadows = [];
    this.wanderers = [];
    this.meshes = { comps: new Map(), fences: new Map(), villagers: new Map() };
    this.player = { rollT: 0, rollCd: 0, slashCd: 0, slashT: 9, hitT: 9, dirX: 0, dirZ: 1, chopCd: 0 };

    this.initScene();
    this.fx = new Fx(this.scene);
    this.genWorld();
    this.ui = new UI27(this);
    this.s = this.freshState();
    this.syncMeshes();
    if (this.proto.scenario) {
      this.loadScenario();
    } else {
      this.startDay(1);
      this.cur = this.newNode(null, 1).id;
      this.ui.toast('1일 · 새벽마다 그날이 운명 나무에 새겨진다', 4);
    }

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
      nid: 1,
      dirs: [],
    };
  }

  // ───────── 운명 나무 ─────────
  newNode(parent, day, snapKey) {
    const n = {
      id: this.nodes.length, parent, day, snap: JSON.stringify(this.s), snapKey: null,
      lines: [], builds: [], gems: [], done: false, left: false, at: this.clock,
    };
    n.snapKey = snapKey ?? n.id;
    this.nodes.push(n);
    this.ev('node', { id: n.id, parent, nday: day });
    return n;
  }

  node(id) { return this.nodes[id]; }
  get curNode() { return this.nodes[this.cur]; }
  children(id) { return this.nodes.filter((n) => n.parent === id); }

  // 노드 a에서 b까지 나무 위로 지나는 노드 목록(a, …, b)
  path(a, b) {
    const up = (id) => { const r = []; for (let x = id; x != null; x = this.nodes[x].parent) r.push(x); return r; };
    const A = up(a);
    const B = up(b);
    const inB = new Set(B);
    const lcaIdx = A.findIndex((x) => inB.has(x));
    if (lcaIdx < 0) {
      // 뿌리가 둘 이상(1일을 다시 산 경우): 뿌리끼리 한 칸으로 잇는다
      return [...A, ...B.reverse()];
    }
    const lca = A[lcaIdx];
    return [...A.slice(0, lcaIdx + 1), ...B.slice(0, B.indexOf(lca)).reverse()];
  }

  hops(a, b) { return a === b ? 0 : this.path(a, b).length - 1; }

  isAncestor(a, b) { for (let x = b; x != null; x = this.nodes[x].parent) if (x === a) return true; return false; }

  rewindCost(id) {
    if (id === this.cur) return 0; // 지금 노드는 무료
    const n = this.nodes[id];
    const base = this.p.rewindPerHop * this.hops(this.cur, id);
    return Math.round(base * this.p.repeatMult ** (this.repeatCount[n.snapKey] || 0));
  }

  rewind(id) {
    const T = this.nodes[id];
    const C = this.curNode;
    const cost = this.rewindCost(id);
    if (!T || cost > this.eteron) { sfx.deny(); return false; }
    const hops = this.hops(this.cur, id);
    const cross = id !== this.cur && !this.isAncestor(id, this.cur);
    const target = JSON.parse(T.snap);
    const abandoned = new Set(this.s.builds.map((b) => b.branch).filter((b) => !target.builds.some((x) => x.branch === b)));
    this.eteron -= cost;
    if (id !== this.cur) {
      this.repeatCount[T.snapKey] = (this.repeatCount[T.snapKey] || 0) + 1;
      this.metric.rewinds++;
      this.metric.hopSum += hops;
      if (cross) this.metric.cross++;
      if (this.forcedTree) this.metric.forced = (this.metric.forced || 0) + 1;
    }
    if (!C.done) { C.left = true; C.lines.push(this.forcedTree ? '— 여기서 쓰러져 운명 나무로' : '— 여기서 운명 나무를 열어 떠남'); }
    // 끝나지 않은 날(잎)은 그 노드를 다시 쓰고, 끝난 날이면 옆에 새 가지를 뻗는다
    let N;
    if (!T.done && !this.children(id).length) {
      N = T;
      N.lines = []; N.builds = []; N.gems = []; N.left = false;
    } else {
      this.clearRuntime();
      this.s = target;
      N = this.newNode(T.parent, T.day, T.snapKey);
    }
    this.clearRuntime();
    this.s = target;
    this.cur = N.id;
    this.timelineSeed = 1 + Math.floor(Math.random() * 1e9);
    // 빌드가 켜지기 전으로 돌아가면, 버린 빌드와 얻은 보석이 아닌 갈래로 만남이 기운다(N10)
    if (abandoned.size) {
      for (const b of BRANCHES) if (!abandoned.has(b) && !this.gems.includes(b)) this.s.tilt[b] += this.p.beforeBuildBonus;
    }
    this.compare = { set: new Set([...abandoned, ...this.s.builds.map((b) => b.branch)]) };
    this.ev('rewind', { from: C.id, to: id, node: N.id, fromDay: C.day, toDay: T.day, hops, cost, cross, abandoned: [...abandoned] });
    this.syncMeshes();
    this.startDay(T.day);
    this.s.player.hp = Math.max(this.s.player.hp, this.p.playerHp * 0.6);
    this.fx.ring(this.s.player.x, this.s.player.z, 0xb59cf0, 22, 1.4);
    this.fx.purify(this.s.player.x, this.s.player.z);
    sfx.rewind(hops);
    this.ui.rewindFx();
    const how = id === C.id ? '같은 날을 다시 산다' : cross ? '버린 가지로 건너왔다' : `${hops}칸 거슬러 왔다`;
    this.ui.toast(`${T.day}일 새벽 · ${how}. 그 뒤의 만남과 마물은 새로 정해진다${abandoned.size ? ' · 운명이 다른 쪽으로 기운다' : ''}`, 4.5);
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

  // P27 장면판: 7일 새벽. 1~6일을 산 줄기(용기 빌드 · 용기 보석)와,
  // 한 번 2일로 돌아가 살아 본 가지(수호 빌드 · 4일 밤 수호 시험 직전에 떠남)가 이미 나무에 있다.
  loadScenario() {
    const J = (id) => JOBS.find((j) => j.id === id);
    const names = this.names;
    const nm = () => names.splice(Math.floor(Math.random() * names.length), 1)[0];
    const live = (plan, tiltTo) => {
      const s = this.s;
      const d = s.day;
      s.phase = 'day'; s.t = 0; s.gain = { courage: 0, guard: 0, purify: 0 };
      s.player.x = 0; s.player.z = 3;
      for (const [kind, jobId, why] of plan) {
        const job = J(jobId);
        if (kind === 'pass') { this.line(`떠돌이 ${job.name}(${BRANCH[job.branch].name})를 ${why}`); continue; }
        const a = s.comps.length * 1.6;
        s.comps.push({ id: `pre${this.nodes.length}-${jobId}`, name: nm(), job: job.id, jobName: job.name, branch: job.branch, hp: COMPANION[job.branch].hp, injured: false, down: false, x: Math.cos(a) * 3, z: Math.sin(a) * 3 });
        this.line(`떠돌이 ${job.name} 합류(${BRANCH[job.branch].name})`);
        const n = s.comps.filter((c) => c.branch === job.branch).length;
        if (n >= 2 && !s.builds.some((b) => b.branch === job.branch)) {
          s.builds.push({ branch: job.branch, day: d });
          s.trials.push({ branch: job.branch, night: d + this.p.trialDelay, done: false });
          this.curNode.builds.push(job.branch);
          this.line(`◆ ${BRANCH[job.branch].name} 빌드가 켜짐 · 시험은 ${d + this.p.trialDelay}일 밤`);
          if (!this.buildsEver.includes(job.branch)) this.buildsEver.push(job.branch);
        }
      }
      s.tilt[tiltTo] += this.p.tiltDayCap;
      this.line('밤을 버팀');
      const tr = s.trials.find((t) => t.night === d && !t.done);
      if (tr) {
        tr.done = true;
        this.gems.push(tr.branch);
        this.curNode.gems.push(tr.branch);
        this.line(`★ ${BRANCH[tr.branch].gem}을 얻음`);
      }
      if (!s.builds.length) s.noBuild++;
      this.curNode.done = true;
      s.day = d + 1;
      s.gain = { courage: 0, guard: 0, purify: 0 };
      this.cur = this.newNode(this.cur, d + 1).id;
    };
    // 줄기: 1~6일
    this.s.day = 1;
    const root = this.newNode(null, 1);
    this.cur = root.id;
    const plan = {
      1: [['join', 'mason']],
      2: [['join', 'swordsman'], ['join', 'shieldbearer']],
      3: [['pass', 'priest', '보냄']],
      4: [['join', 'hunter']],
      5: [['pass', 'smith', '칸이 가득해 보냄']],
      6: [['pass', 'swordsman', '보냄']],
    };
    const day2 = { id: null };
    for (let d = 1; d <= 6; d++) {
      if (d === 2) day2.id = this.cur;
      live(plan[d], 'courage');
    }
    const tip = this.cur;
    // 가지: 2일 새벽으로 한 번 돌아가 수호 쪽을 살아 봄
    const A2 = this.nodes[day2.id];
    this.s = JSON.parse(A2.snap);
    this.cur = this.newNode(A2.parent, 2, A2.snapKey).id;
    this.repeatCount[A2.snapKey] = 1;
    live([['join', 'smith'], ['pass', 'swordsman', '보냄']], 'guard');
    live([['join', 'herbalist']], 'guard');
    const b4 = this.curNode;
    b4.left = true;
    b4.lines.push('— 수호 시험 날 새벽, 여기서 운명 나무를 열어 떠남');
    // 다시 줄기 끝(7일 새벽)으로
    this.s = JSON.parse(this.nodes[tip].snap);
    this.cur = tip;
    this.eteron = this.p.scenarioEteron;
    this.metric = { rewinds: 0, hopSum: 0, newBuild: 0, cross: 0 };
    this.ev('scenario', { day: 7, eteron: this.eteron, gems: [...this.gems], nodes: this.nodes.length });
    this.syncMeshes();
    this.startDay(7);
    this.openTree(false, `7일 새벽 · 보석 ${this.gems.length}/${this.p.gemsToWin} · 남은 날 ${this.p.daysToWin - 6}일`);
  }

  line(text) { this.curNode?.lines.push(text); }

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

  // ───────── 세계 ─────────
  genWorld() {
    const r = rng(this.gameSeed);
    const pool = [...JOBS];
    const jobs = [];
    if (this.proto.scenario) {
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
    const wall = new THREE.MeshStandardMaterial({ color: 0x7a6650, roughness: 0.9 });
    const roofM = new THREE.MeshStandardMaterial({ color: 0x5a3328, roughness: 0.8 });
    this.windowMat = new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffb860, emissiveIntensity: 0 });
    for (const v of this.village) {
      const g = new THREE.Group();
      const house = new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 3), wall);
      house.position.y = 1.1;
      house.castShadow = true;
      house.receiveShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.5, 4), roofM);
      roof.position.y = 2.95;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.6), this.windowMat);
      const toC = Math.atan2(VILLAGE.x - v.hx, VILLAGE.z - v.hz);
      win.position.set(Math.sin(toC) * 1.51, 1.3, Math.cos(toC) * 1.51);
      win.rotation.y = toC;
      g.add(house, roof, win);
      g.position.set(v.hx, 0, v.hz);
      this.scene.add(g);
      const mesh = this.person(0xc9c2b4, 1.6, 0x8a7a60);
      mesh.position.set(v.x, 0, v.z);
      this.scene.add(mesh);
      this.meshes.villagers.set(v.id, mesh);
    }
    // 마을 등불
    this.villageLight = new THREE.PointLight(0xffb860, 0, 26, 1.6);
    this.villageLight.position.set(VILLAGE.x, 4, VILLAGE.z);
    this.scene.add(this.villageLight);

    // 숲
    this.trees = [];
    const leafMats = [0x2f5a35, 0x2a5030, 0x36633a, 0x284a2e].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }));
    const bark = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
    const cone1 = new THREE.ConeGeometry(1.3, 2.4, 7);
    const cone2 = new THREE.ConeGeometry(0.95, 1.9, 7);
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 1, 6);
    let tries = 0;
    while (this.trees.length < 52 && tries++ < 3000) {
      const x = (r() * 2 - 1) * (this.p.mapHalf - 3);
      const z = (r() * 2 - 1) * (this.p.mapHalf - 3);
      if (Math.hypot(x, z) < this.p.lightR + 4) continue;
      if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 11) continue;
      if (this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3)) continue;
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
      const sc = 0.8 + r() * 0.5;
      g.scale.setScalar(sc);
      g.rotation.y = r() * 6;
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.trees.push({ x, z, mesh: g, sc });
    }
    // 풀과 돌(분위기)
    const tuft = new THREE.ConeGeometry(0.12, 0.5, 4);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x4f6b3e, roughness: 1 });
    const grass = new THREE.InstancedMesh(tuft, grassMat, 900);
    const rock = new THREE.DodecahedronGeometry(0.4, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x5e6066, roughness: 0.9, flatShading: true });
    const rocks = new THREE.InstancedMesh(rock, rockMat, 70);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sv = new THREE.Vector3();
    for (let i = 0; i < 900; i++) {
      const x = (r() * 2 - 1) * this.p.mapHalf;
      const z = (r() * 2 - 1) * this.p.mapHalf;
      q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.4, r() * 6, (r() - 0.5) * 0.4));
      sv.setScalar(0.6 + r() * 0.9);
      m4.compose(new THREE.Vector3(x, 0.2, z), q, sv);
      grass.setMatrixAt(i, m4);
    }
    for (let i = 0; i < 70; i++) {
      const x = (r() * 2 - 1) * this.p.mapHalf;
      const z = (r() * 2 - 1) * this.p.mapHalf;
      if (Math.hypot(x, z) < 4) continue;
      q.setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6));
      sv.set(0.6 + r() * 1.4, 0.4 + r() * 0.6, 0.6 + r() * 1.4);
      m4.compose(new THREE.Vector3(x, 0.1, z), q, sv);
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
    g.userData.head = head;
    return g;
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
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(this.p.mapHalf * 2 + 60, this.p.mapHalf * 2 + 60),
      new THREE.MeshStandardMaterial({ color: 0x55664a, map: this.groundTexture(), roughness: 1 }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    s.add(this.ground);
    this.groundDay = new THREE.Color(0x55664a);
    this.groundNight = new THREE.Color(0x26304a);
    // 화로: 돌 둘레, 장작, 겹불꽃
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
    this.flameCore = new THREE.MeshBasicMaterial({ color: 0xffe3a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.7, 12, 1, true), this.flameMat);
    this.flame.position.y = 1.15;
    this.flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.1, 10, 1, true), this.flameCore);
    this.flame2.position.y = 0.9;
    this.hearthLight = new THREE.PointLight(0xffa040, 30, 34, 1.5);
    this.hearthLight.position.set(0, 2.5, 0);
    this.hearthLight.castShadow = true;
    this.hearthLight.shadow.mapSize.set(512, 512);
    s.add(this.flame, this.flame2, this.hearthLight);
    // 불빛 경계: 가는 선 + 부드러운 띠
    this.ring = new THREE.Mesh(new THREE.RingGeometry(this.p.lightR - 0.08, this.p.lightR, 96), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.6, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.glow = new THREE.Mesh(new THREE.RingGeometry(this.p.lightR - 1.6, this.p.lightR, 96), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = 0.025;
    s.add(this.ring, this.glow);
    // 나: 망토와 칼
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
    // 베기 호: 가운데가 밝은 띠
    const arc = new THREE.RingGeometry(0.9, this.p.slashRange + 0.2, 24, 3, -this.p.slashArc / 2, this.p.slashArc);
    const cols = [];
    const pos = arc.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const rr = Math.hypot(pos.getX(i), pos.getY(i));
      const k = 1 - Math.abs((rr - 0.9) / (this.p.slashRange - 0.7) - 0.65) * 1.6;
      const v = Math.max(0, k);
      cols.push(v, v, v);
    }
    arc.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    this.slashMesh = new THREE.Mesh(arc, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.slashMesh.rotation.x = -Math.PI / 2;
    this.slashMesh.position.y = 0.9;
    s.add(this.slashMesh);

    // 입력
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
      if (k === 'f') this.placeFence();
      if (k === 't') this.openTree(false);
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
        rail.castShadow = true;
        m.add(rail);
      }
      m.userData.mat = mat;
      m.position.set(f.x, 0, f.z);
      m.rotation.y = f.rot;
      this.scene.add(m);
      this.meshes.fences.set(f.id, m);
    }
    for (const v of s.villagers) this.meshes.villagers.get(v.id).visible = !v.joined;
    this.updateFlame();
  }

  updateFlame() {
    const last = this.s.builds[this.s.builds.length - 1];
    const col = last ? BRANCH[last.branch].color : 0xff8a2a;
    this.flameMat.color.set(col);
    this.hearthLight.color.set(last ? col : 0xffa040);
    this.ring.material.color.set(last ? col : 0xffb347);
    this.glow.material.color.set(last ? col : 0xffb347);
    this.flameColor = col;
  }

  // ───────── 하루 ─────────
  startDay(d) {
    const s = this.s;
    s.day = d;
    s.phase = 'day';
    s.t = 0;
    s.gain = { courage: 0, guard: 0, purify: 0 };
    const r = rng(this.timelineSeed + d * 7919);
    const n = d === 1 ? 1 : this.p.wanderersPerDay[r() < this.p.secondWanderer ? 1 : 0];
    const sh = this.shares();
    for (let i = 0; i < n; i++) {
      const x = r();
      const branch = x < sh.courage ? 'courage' : x < sh.courage + sh.guard ? 'guard' : 'purify';
      const job = pick(r, JOBS.filter((j) => j.branch === branch));
      let px; let pz;
      for (let k = 0; k < 30; k++) {
        const a = r() * Math.PI * 2;
        const dist = 16 + r() * 20;
        px = Math.cos(a) * dist;
        pz = Math.sin(a) * dist;
        if (Math.hypot(px - VILLAGE.x, pz - VILLAGE.z) > 12) break;
      }
      const name = pick(r, this.names);
      const mesh = this.person(0x9fa6b2, 1.55, 0x55504a);
      const lamp = new THREE.PointLight(0xfff0c0, 4, 7, 2);
      lamp.position.set(0.5, 1.3, 0.3);
      mesh.add(lamp);
      const mark = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      mark.position.y = 2.5;
      mesh.add(mark);
      mesh.userData.mark = mark;
      mesh.position.set(px, 0, pz);
      this.scene.add(mesh);
      this.wanderers.push({ id: `w${d}-${i}-${this.timelineSeed % 1000}`, name, job, branch, x: px, z: pz, mesh, met: false });
    }
    this.ev('day', { wanderers: this.wanderers.map((w) => w.job.name), shares: sh, node: this.cur });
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
      const g = new THREE.Group();
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 26, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = 13;
      const disc = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.2, 32), new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.05;
      g.add(beam, disc);
      g.userData.beam = beam;
      g.position.set(Math.cos(a) * (this.p.mapHalf - 3), 0, Math.sin(a) * (this.p.mapHalf - 3));
      this.scene.add(g);
      return g;
    });
    const trial = this.trialTonight();
    if (trial) sfx.trial(); else sfx.dusk();
    this.ui.toast(trial ? `해질녘 · 오늘 밤은 ${BRANCH[trial.branch].name}의 시험이다. 새벽까지 버텨라` : `해질녘 · ${nd === 1 ? '한 곳' : '두 곳'}에서 무리가 온다(붉은 빛기둥)`, 3.5);
  }

  trialTonight() { return this.s.trials.find((t) => t.night === this.s.day && !t.done); }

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
    sfx.night();
    this.ev('night', { count: n, trial: trial?.branch });
  }

  spawn(type, a) {
    const def = MONSTER[type];
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.8, emissive: 0x000000, flatShading: true });
    const eyeM = new THREE.MeshBasicMaterial({ color: type === 'goblin' ? 0xffe14a : 0xff3030 });
    let body;
    let eyeY;
    let eyeZ;
    if (type === 'goblin') {
      body = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 7), mat);
      body.position.y = 0.6;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat);
      head.position.y = 1.35;
      g.add(head);
      eyeY = 1.4; eyeZ = 0.27;
    } else if (type === 'brute') {
      body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 2.6), mat);
      body.position.y = 1.4;
      for (const sx of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }));
        horn.position.set(sx * 0.8, 2.9, 0.9);
        horn.rotation.x = 0.4;
        g.add(horn);
      }
      const aura = new THREE.Mesh(new THREE.RingGeometry(1.8, 2.6, 32), new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.06;
      g.add(aura);
      g.userData.aura = aura;
      eyeY = 1.9; eyeZ = 1.31;
      sfx.brute();
      this.shake = Math.max(this.shake, 0.6);
    } else {
      body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 1.3), mat);
      body.position.y = 0.6;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.55), mat);
      head.position.set(0, 0.85, 0.8);
      const ear1 = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.25, 4), mat);
      ear1.position.set(-0.15, 1.15, 0.7);
      const ear2 = ear1.clone();
      ear2.position.x = 0.15;
      g.add(head, ear1, ear2);
      eyeY = 0.92; eyeZ = 1.08;
    }
    body.castShadow = true;
    g.add(body);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(type === 'brute' ? 0.14 : 0.06, 6, 6), eyeM);
      eye.position.set(sx * (type === 'brute' ? 0.5 : 0.13), eyeY, eyeZ);
      g.add(eye);
    }
    const d = this.p.mapHalf - 3;
    g.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    this.scene.add(g);
    this.monsters.push({ type, def, hp: def.hp, x: g.position.x, z: g.position.z, cd: 0, mesh: g, mat, flash: 0, kx: 0, kz: 0, bob: Math.random() * 6 });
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
        this.curNode.gems.push(trial.branch);
        this.eteron += this.p.eteronPerGem;
        this.line(`★ ${BRANCH[trial.branch].gem}을 얻음 · 💠+${this.p.eteronPerGem}`);
        this.ev('gem', { branch: trial.branch });
        this.fx.pillar(0, 0, BRANCH[trial.branch].color, 40, 3);
        sfx.gem(trial.branch);
        this.ui.banner(`★ ${BRANCH[trial.branch].gem}`, `보석 ${this.gems.length}/${this.p.gemsToWin} · 돌아가도 보석은 남는다`, BRANCH[trial.branch].css);
      } else {
        this.line(`${BRANCH[trial.branch].name} 시험을 다시 버팀(이미 가진 보석)`);
      }
    }
    this.curNode.done = true;
    if (this.gems.length >= this.p.gemsToWin) { this.finish('win'); return; }
    if (s.day >= this.p.daysToWin) {
      this.ev('timeup');
      this.openTree(true, `${this.p.daysToWin}일이 지났다 · 보석 ${this.gems.length}/${this.p.gemsToWin}`);
      return;
    }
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
    const d = s.day + 1;
    this.startDay(d);
    this.cur = this.newNode(this.cur, d).id;
    sfx.dawn();
    if (!trial || this.gems.length < 2) this.ui.toast(`${d}일 새벽 · 어제가 운명 나무에 새겨졌다`, 2.5);
  }

  inLight(x, z) { return Math.hypot(x - HEARTH.x, z - HEARTH.z) <= this.p.lightR; }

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
      const kb = m.type === 'brute' ? 0.3 : 3.2;
      m.kx += (dx / (d || 1)) * kb;
      m.kz += (dz / (d || 1)) * kb;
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

  hurtMonster(m, dmg, byMe) {
    m.hp -= dmg;
    if (dmg >= 2) m.flash = 0.1;
    if (m.hp > 0) return;
    this.scene.remove(m.mesh);
    this.monsters = this.monsters.filter((o) => o !== m);
    this.kills++;
    this.fx.kill(m.x, m.z, m.def.color);
    sfx.kill();
    if (byMe) this.addTilt('courage', '마물을 베어 용기 쪽으로');
    if (m.type !== 'brute') {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20), new THREE.MeshBasicMaterial({ color: 0x3a1f5a, transparent: true, opacity: 0.85, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(m.x, 0.05, m.z);
      this.scene.add(mesh);
      this.shadows.push({ x: m.x, z: m.z, mesh, t: Math.random() });
    } else {
      this.fx.pillar(m.x, m.z, 0xff5a3a, 18, 1.5);
      this.shake = 1;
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
    } else if (n.kind === 'hearth') {
      this.openTree(false);
    } else if (n.kind === 'wanderer') {
      n.o.met = true;
      sfx.talk();
      this.ui.meet({
        who: `떠돌이 ${n.o.name}`, job: n.o.job, branch: n.o.branch,
        text: '불빛을 보고 왔다. 함께 밤을 버티겠다고 한다.',
        onYes: () => this.join({ id: n.o.id, name: n.o.name, job: n.o.job, from: '떠돌이' }, () => {
          this.scene.remove(n.o.mesh);
          this.wanderers = this.wanderers.filter((w) => w !== n.o);
        }),
        onNo: () => this.line(`떠돌이 ${n.o.job.name}(${BRANCH[n.o.branch].name})를 보냄`),
      });
    } else if (n.kind === 'villager') {
      const v = n.o;
      const st = n.st;
      this.known[v.id] = true;
      sfx.talk();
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
      sfx.join(who.job.branch);
      this.fx.ring(s.player.x, s.player.z, BRANCH[who.job.branch].color, 4, 0.7);
      this.syncMeshes();
      this.checkBuild();
      this.ui.render();
    };
    if (s.comps.length < this.p.slots) { add(); return; }
    this.ui.swap(s.comps, (cid) => {
      const c = s.comps.find((x) => x.id === cid);
      s.comps = s.comps.filter((x) => x.id !== cid);
      this.line(`${c.jobName} ${c.name}를 떠나보냄`);
      sfx.farewell();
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
      this.curNode.builds.push(b);
      this.line(`◆ ${BRANCH[b].name} 빌드가 켜짐 · 시험은 ${night}일 밤`);
      this.ev('build', { branch: b });
      if (!this.buildsEver.includes(b)) this.buildsEver.push(b);
      if (this.compare && !this.compare.set.has(b)) {
        this.metric.newBuild++;
        this.compare.set.add(b);
        this.ev('newBuildAfterRewind', { branch: b });
      }
      this.updateFlame();
      this.fx.pillar(0, 0, BRANCH[b].color, 30, 2.4);
      sfx.build(b);
      this.ui.banner(`${BRANCH[b].name} 빌드가 켜졌다`, `화로가 ${BRANCH[b].name}의 색으로 탄다 · ${night}일 밤에 ${BRANCH[b].name}의 시험이 온다`, BRANCH[b].css);
    }
  }

  placeFence() {
    const s = this.s;
    const m = this.mouse;
    if (Math.hypot(m.x - s.player.x, m.z - s.player.z) > 7) { sfx.deny(); this.ui.toast('너무 멀다(7m 안)', 1.2); return; }
    if (s.wood < this.p.fenceCost) { sfx.deny(); this.ui.toast(`🪵 나무가 모자라다(${this.p.fenceCost})`, 1.2); return; }
    if (Math.hypot(m.x, m.z) < 2) return;
    s.wood -= this.p.fenceCost;
    const rot = -Math.atan2(m.z, m.x) + Math.PI / 2;
    s.fences.push({ id: `f${s.nid++}`, x: m.x, z: m.z, rot, hp: this.p.fenceHp });
    this.syncMeshes();
    sfx.fence();
    this.fx.dust(m.x, m.z);
    this.addTilt('guard', '울타리를 세워 수호 쪽으로');
  }

  openTree(forced, title) {
    if (!forced && !this.inLight(this.s.player.x, this.s.player.z)) { sfx.deny(); this.ui.toast('운명 나무는 화로 곁에서 연다(T)', 1.5); return; }
    this.paused = true;
    this.forcedTree = forced;
    sfx.treeOpen();
    this.ui.tree(forced, title);
  }

  down(why) {
    if (this.over || this.paused) return;
    this.ev('down', { why });
    this.line(why);
    this.shake = 0.8;
    this.openTree(true, why);
  }

  finish(result) {
    if (this.over) return;
    this.over = true;
    this.paused = true;
    this.ev('end', { result });
    if (result === 'win') sfx.win();
    this.ui.result(result, this.summary(result));
  }

  summary(result) {
    const m = this.metric;
    const forks = this.nodes.reduce((n, x) => n + Math.max(0, this.children(x.id).length - 1), 0) + Math.max(0, this.nodes.filter((x) => x.parent == null).length - 1);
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
      rewindLog: this.log.filter((e) => e.type === 'rewind').map((e) => `${e.fromDay}→${e.toDay}일${e.cross ? '(다른 가지)' : ''} ${e.hops}칸 💠${e.cost}`),
      metrics: {
        '되돌림 횟수': m.rewinds,
        '되돌린 거리': m.rewinds ? Math.round((m.hopSum / m.rewinds) * 10) / 10 : 0,
        '되돌린 뒤 다른 빌드': m.newBuild,
        '다른 가지로 건너감': m.cross,
        '갈림 수': forks,
      },
      tree: this.nodes.map((n) => ({ id: n.id, parent: n.parent, day: n.day, done: n.done, left: n.left, builds: n.builds, gems: n.gems, lines: n.lines })),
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
        this.spawn(q.type, q.a);
      }
    }

    this.updatePlayer(dt);
    this.updateComps(dt);
    this.updateMonsters(dt);
    if (this.paused) return;
    // 불씨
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
      for (const m of [...this.monsters]) {
        if (!this.inLight(m.x, m.z)) continue;
        if (Math.random() < dt * 3) this.fx.emit(1, { x: m.x, z: m.z, y: 0.6, color: 0xd8c8ff, speed: 0.5, up: 2, gravity: -1, life: 0.6, size: 0.4 });
        this.hurtMonster(m, dot, false);
      }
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
      c.moving = d > reach;
      if (d > reach) {
        const st = Math.min(d - reach, def.speed * dt);
        c.x += (dx / d) * st;
        c.z += (dz / d) * st;
        c.face = Math.atan2(dx, dz);
      } else if (foe && tx === foe.m.x && def.dmg && c.cd <= 0) {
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
      this.line(`${c.jobName} ${c.name}가 다시 쓰러져 죽음`);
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
      const aggro = m.type === 'brute' ? 4 : 6;
      let tgt = { kind: 'hearth', x: HEARTH.x, z: HEARTH.z, r: HEARTH.r };
      let best = Math.hypot(pl.x - m.x, pl.z - m.z);
      if (best < aggro) tgt = { kind: 'player', x: pl.x, z: pl.z, r: 0.4 };
      for (const c of s.comps) {
        if (c.down) continue;
        const d = Math.hypot(c.x - m.x, c.z - m.z);
        if (d < aggro && d < best) { best = d; tgt = { kind: 'comp', c, x: c.x, z: c.z, r: 0.4 }; }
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
      const reach = tgt.r + m.def.r + 0.5;
      // 밀려남
      m.x += m.kx * dt * 8; m.z += m.kz * dt * 8;
      const kd = Math.exp(-12 * dt);
      m.kx *= kd; m.kz *= kd;
      if (d > reach) {
        const st = Math.min(d - reach, m.def.speed * dt);
        m.x += (dx / d) * st;
        m.z += (dz / d) * st;
        m.walk = true;
      } else if (m.cd <= 0) {
        m.walk = false;
        m.cd = m.def.cd;
        m.lunge = 0.15;
        if (tgt.kind === 'player') this.hurtPlayer(m.def.dmg);
        else if (tgt.kind === 'comp') this.hurtComp(tgt.c, m.def.dmg);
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
      if (m.mesh.userData.aura) m.mesh.userData.aura.material.opacity = 0.35 + Math.sin(this.clock * 6) * 0.15;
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
    // 칼 휘두르기
    const sw = Math.min(1, P.slashT / 0.16);
    const side = P.slashSide || 1;
    this.sword.rotation.y = sw < 1 ? side * (1.3 - 2.6 * (1 - (1 - sw) ** 3)) : side * -0.3 + 0.6;
    this.aim.position.set(this.mouse.x, 0.04, this.mouse.z);
    this.slashMesh.material.opacity = Math.max(0, this.slashMesh.material.opacity - dt * 7);
    this.slashMesh.scale.setScalar(1 + (1 - this.slashMesh.material.opacity) * 0.15);
    for (const c of s.comps) {
      const m = this.meshes.comps.get(c.id);
      if (!m) continue;
      const atk = (c.atkT ?? 9) < 0.18 ? Math.sin((c.atkT / 0.18) * Math.PI) * 0.4 : 0;
      m.position.set(c.x, c.down ? 0.4 : c.moving ? Math.abs(Math.sin(this.clock * 11 + c.x)) * 0.07 : 0, c.z);
      if (c.face != null) m.rotation.y = c.face;
      m.rotation.x = atk;
      m.rotation.z = c.down ? Math.PI / 2 : 0;
      m.userData.gem.rotation.y += dt * 2;
      m.userData.gem.position.y = 2.15 + Math.sin(this.clock * 3 + c.x) * 0.08;
    }
    for (const w of this.wanderers) {
      w.mesh.userData.mark.position.y = 2.5 + Math.sin(this.clock * 4) * 0.15;
      w.mesh.userData.mark.rotation.y += dt * 2;
    }
    for (const t of this.trees) {
      if (t.wob > 0) { t.wob = Math.max(0, t.wob - dt); t.mesh.rotation.z = Math.sin(t.wob * 60) * t.wob * 0.4; }
    }
    for (const f of s.fences) {
      const m = this.meshes.fences.get(f.id);
      if (m) m.userData.mat.color.setHex(f.hp < this.p.fenceHp * 0.4 ? 0x5a3a22 : 0x8a6a42);
    }
    for (const mk of this.dirMarkers || []) mk.userData.beam.material.opacity = 0.25 + Math.sin(this.clock * 5) * 0.12;
    const night = s.phase === 'night';
    for (const v of this.village) this.meshes.villagers.get(v.id).visible = !night && !s.villagers.find((x) => x.id === v.id).joined;
    // 낮 · 해질녘 · 밤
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
    this.windowMat.emissiveIntensity = (1 - f) * 1.6;
    this.villageLight.intensity = (1 - f) * 30;
    // 카메라(흔들림 포함)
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
