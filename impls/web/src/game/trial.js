import * as THREE from 'three';
import { ENEMY_TYPES, buildPacks, mixCount, mixText } from './enemies.js';

// 88번: 되돌림 시험 루프(P17).
// 문턱(베이스캠프: 오브와 신의 대리인) → 짧은 낮 → 밤에 웨이브가 끝까지 순서대로 → 회관이 무너지면
// 밤 직전으로 되돌리고 문턱으로. 마을·자원·에테론·레벨은 남고, 막은 웨이브 다음부터 다시 온다.

// 한 웨이브에 처음 나오는 종류는 많아야 하나(88번 3절 4). big: 보스(멀리서 걸어온다).
export const TRIAL_WAVES = [
  { mix: { shade: 20 } },
  { mix: { shade: 28 } },
  { mix: { shade: 14, runner: 8 } },
  { mix: { shade: 18, runner: 10, swarm: 18 } },
  { mix: { shade: 20, swarm: 24, shell: 5 } },
  { mix: { giant: 1, shade: 18, runner: 12 }, boss: true },
  { mix: { shade: 24, runner: 14, shell: 8, hammer: 5 } },
  { mix: { shade: 24, swarm: 30, shell: 8, spitter: 8 } },
  { mix: { runner: 20, swarm: 36, hammer: 8, splitter: 8 } },
  { mix: { shade: 30, shell: 12, spitter: 10, wing: 14 } },
  { mix: { shade: 36, runner: 20, swarm: 40, hammer: 10, rock: 3 } },
  { mix: { boss: 1, shade: 30, runner: 20, shell: 14, wing: 12, rock: 3 }, boss: true },
];

const DIRS = ['동', '남동', '남', '남서', '서', '북서', '북', '북동'];
const dirOf = (x, z) => (Math.hypot(x, z) < 4 ? '가운데' : `${DIRS[Math.round(Math.atan2(z, x) / (Math.PI / 4) + 8) % 8]}쪽`);
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c % 28 ? a : b; };

export class Trial {
  constructor(g) {
    this.g = g;
    this.waves = g.p.trialWaves || TRIAL_WAVES;
    this.mode = 'camp'; // camp | orb | village
    this.cleared = 0; // 막은 웨이브 수(진척)
    this.best = 0;
    this.attempts = [];
    this.marker = null;
    this.say = '그대는 이승과 저승의 문턱에 섰다. 오브로 마을을 보고, 시험을 받으라.';
    this.t = 0;
    this.buildCamp();
    this.buildDom();
    this.onMove = (e) => this.pointer(e);
    this.onDown = (e) => this.click(e);
    g.world.canvas.addEventListener('pointermove', this.onMove);
    g.world.canvas.addEventListener('pointerdown', this.onDown);
    this.enterCamp();
  }

  // ---------- 문턱(베이스캠프) 장면 ----------
  buildCamp() {
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color(0x07050d);
    s.fog = new THREE.Fog(0x07050d, 16, 46);
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    s.add(new THREE.HemisphereLight(0x8c7cd0, 0x0c0814, 0.9));
    const key = new THREE.DirectionalLight(0xd8ccff, 0.9);
    key.position.set(-4, 9, 7);
    s.add(key);

    // 텅 빈 공간에 떠 있는 둥근 바닥과 문양 고리
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.6, 0.6, 64), new THREE.MeshStandardMaterial({ color: 0x1b1626, roughness: 0.95 }));
    floor.position.y = -0.3;
    s.add(floor);
    const rune = new THREE.Mesh(new THREE.RingGeometry(6.6, 6.85, 96), new THREE.MeshBasicMaterial({ color: 0x8a5cf0, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
    rune.rotation.x = -Math.PI / 2;
    rune.position.y = 0.01;
    s.add(rune);
    const rune2 = new THREE.Mesh(new THREE.RingGeometry(3.3, 3.4, 72), new THREE.MeshBasicMaterial({ color: 0x8a5cf0, transparent: true, opacity: 0.3, side: THREE.DoubleSide }));
    rune2.rotation.x = -Math.PI / 2;
    rune2.position.set(-2.2, 0.012, 0);
    s.add(rune2);
    this.rune = rune;

    // 어둠 속을 천천히 떠오르는 티끌
    const N = 260;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.random() * 18;
      pos.set([Math.cos(a) * r, Math.random() * 12 - 2, Math.sin(a) * r - 3], i * 3);
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xb79cff, size: 0.07, transparent: true, opacity: 0.7, depthWrite: false }));
    s.add(this.motes);

    this.orb = this.buildOrb();
    this.orb.position.set(-2.2, 0, 0);
    s.add(this.orb);
    this.agent = this.buildAgent();
    this.agent.position.set(2.3, 0, 0.4);
    this.agent.rotation.y = -0.35;
    s.add(this.agent);
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2(9, 9);
    this.hover = null;
  }

  // 보라색 오브: 높게 자라난 받침(꼬인 줄기 셋)이 위에서 갈래로 벌어져 오브 아래쪽을 살짝 감싸 쥔다.
  buildOrb() {
    const grp = new THREE.Group();
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3a3048, roughness: 0.85, emissive: 0x140a22 });
    const top = 3.3;
    for (let v = 0; v < 3; v++) {
      const ph = (v * Math.PI * 2) / 3;
      const pts = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const a = ph + t * Math.PI * 2.4;
        const r = 0.34 * (1 - t) + 0.12 + 0.05 * Math.sin(t * 9 + v);
        pts.push(new THREE.Vector3(Math.cos(a) * r, t * top, Math.sin(a) * r));
      }
      grp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.11 - v * 0.012, 8), stemMat));
    }
    // 바닥으로 뻗은 뿌리
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      const pts = [new THREE.Vector3(Math.cos(a) * 0.2, 0.45, Math.sin(a) * 0.2), new THREE.Vector3(Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6), new THREE.Vector3(Math.cos(a + 0.2) * 1.1, 0.03, Math.sin(a + 0.2) * 1.1)];
      grp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.07, 6), stemMat));
    }
    // 위쪽 갈래(발톱): 오브 아래 절반을 감싸고 끝은 적도보다 조금 아래에서 멈춘다
    const R = 0.78;
    const cy = top + R * 0.82;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const at = (r, y) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const pts = [at(0.1, top - 0.15), at(0.45, top + 0.02), at(R + 0.04, cy - 0.45), at(R + 0.05, cy - 0.12), at(R - 0.06, cy + 0.06)];
      const curve = new THREE.CatmullRomCurve3(pts);
      grp.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.06, 6), stemMat));
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), stemMat);
      tip.position.copy(pts[4]);
      tip.lookAt(pts[4].clone().add(curve.getTangent(1)));
      tip.rotateX(Math.PI / 2);
      grp.add(tip);
    }
    const orbMat = new THREE.MeshStandardMaterial({ color: 0x8e52ff, emissive: 0x5a22c8, emissiveIntensity: 1.1, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.9 });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), orbMat);
    ball.position.y = cy;
    grp.add(ball);
    const core = new THREE.Mesh(new THREE.SphereGeometry(R * 0.45, 24, 16), new THREE.MeshBasicMaterial({ color: 0xe6d2ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    core.position.y = cy;
    grp.add(core);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xa070ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.y = cy;
    glow.scale.setScalar(4);
    grp.add(glow);
    const light = new THREE.PointLight(0xa070ff, 6, 14, 1);
    light.position.y = cy;
    grp.add(light);
    grp.userData = { ball, core, glow, light, orbMat, cy, top: cy + R + 0.3 };
    return grp;
  }

  // 신의 대리인: 얼굴이 없는(후드 속이 비어 어두운) 로브 입은 사람 모습
  buildAgent() {
    const grp = new THREE.Group();
    const robe = new THREE.MeshStandardMaterial({ color: 0x2c2338, roughness: 0.95, emissive: 0x0c0614 });
    const prof = [[0.82, 0], [0.78, 0.15], [0.66, 0.8], [0.54, 1.5], [0.46, 2.0], [0.4, 2.25], [0.2, 2.42], [0.001, 2.45]].map(([x, y]) => new THREE.Vector2(x, y));
    grp.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 40), robe));
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.68, 0.55, 32, 1, true), robe);
    mantle.position.y = 2.05;
    grp.add(mantle);
    // 후드: 앞이 트인 반구. 속은 검은 구라 얼굴이 보이지 않는다
    const open = 1.7;
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.44, 32, 20, Math.PI / 2 + open / 2, Math.PI * 2 - open, 0, Math.PI * 0.72), new THREE.MeshStandardMaterial({ color: 0x2c2338, roughness: 0.95, emissive: 0x0c0614, side: THREE.DoubleSide }));
    hood.position.set(0, 2.62, -0.02);
    hood.scale.set(1, 1.12, 1.05);
    grp.add(hood);
    const peak = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 16), robe);
    peak.position.set(0, 3.12, -0.12);
    peak.rotation.x = -0.45;
    grp.add(peak);
    const voidM = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    voidM.position.set(0, 2.58, 0.02);
    grp.add(voidM);
    // 소매: 앞에서 두 손을 모은 모양(손은 소매 속)
    for (const sx of [-1, 1]) {
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 1.05, 16), robe);
      sleeve.position.set(sx * 0.3, 1.62, 0.36);
      sleeve.rotation.set(0.95, 0, sx * -0.55);
      grp.add(sleeve);
    }
    const trimMat = new THREE.MeshBasicMaterial({ color: 0x8a5cf0, transparent: true, opacity: 0.8 });
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.02, 6, 48), trimMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.06;
    grp.add(trim);
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.018, 6, 40), trimMat);
    sash.rotation.x = Math.PI / 2;
    sash.position.y = 1.45;
    grp.add(sash);
    grp.userData = { robe, trimMat, top: 3.5 };
    return grp;
  }

  buildDom() {
    const root = this.g.root;
    const el = (this.el = document.createElement('div'));
    el.className = 'camp';
    el.innerHTML = `
      <div class="camptop"><div class="ttl">문턱</div><div class="sub" data-k="sub"></div><div class="eth">에테론 <b data-k="eth">0</b></div></div>
      <div class="camptr"><button class="btn" data-a="mute"></button><button class="btn" data-a="end">결과</button><button class="btn" data-a="hub">허브</button></div>
      <div class="camplabel" data-k="lorb"><b>오브</b><span>마을을 보고 시험을 받는다</span></div>
      <div class="camplabel" data-k="lagent"><b>신의 대리인</b><span>강화 트리</span></div>
      <div class="campsay" data-k="say"></div>
      <div class="camphint">오브나 신의 대리인을 누르세요</div>
      <div class="orbveil"></div>
      <div class="orbpanel" data-k="orbp"></div>`;
    root.appendChild(el);
    this.q = (k) => el.querySelector(`[data-k="${k}"]`);
    el.querySelector('.camptr').addEventListener('click', (e) => {
      const a = e.target.dataset.a;
      if (a === 'mute') this.g.ui.onTop('mute');
      if (a === 'end') { this.toVillage(false); this.g.finish('manual'); }
      if (a === 'hub') location.href = location.pathname;
    });
  }

  // ---------- 전환 ----------
  enterCamp() {
    const g = this.g;
    this.mode = 'camp';
    g.cancelPlacing();
    g.ui.el.style.display = 'none';
    g.ui.gui?.hide();
    this.el.classList.add('on');
    this.el.classList.remove('orb');
    this.q('say').textContent = this.say;
    this.q('sub').textContent = this.progressText();
    g.world.canvas.style.cursor = '';
  }

  // 오브로 마을을 내려다본다
  openOrb() {
    const g = this.g;
    this.mode = 'orb';
    this.el.classList.add('orb');
    this.saveCam = { d: g.world.distance, t: g.world.target.clone() };
    g.world.distance = Math.min(150, g.world.mapSize * 0.75);
    g.world.target.set(0, 0, 0);
    g.world.setDayFactor(1);
    const next = this.waves[this.cleared];
    const n = g.citizens.length;
    const blds = g.buildings.filter((b) => !b.def.biome).length;
    const last = this.attempts[this.attempts.length - 1];
    this.q('orbp').innerHTML = `
      <h3>오브 · 숲의 마을</h3>
      <div class="row"><span>시험</span><b>웨이브 ${this.waves.length}개를 모두 막으면 통과</b></div>
      <div class="row"><span>막은 웨이브</span><b>${this.cleared} / ${this.waves.length}</b></div>
      <div class="row"><span>도전</span><b>${this.attempts.length}번${last ? ` · 지난번 웨이브 ${last.reached}에서 무너짐` : ''}</b></div>
      <div class="row"><span>마을</span><b>건물 ${blds}채 · 시민 ${n}명 · 나무 ${Math.floor(g.res.wood)} · 돌 ${Math.floor(g.res.stone)}</b></div>
      ${next ? `<div class="row"><span>다음 웨이브 ${this.cleared + 1}${next.boss ? ' · 보스' : ''}</span><b>${mixText(next.mix)}</b></div>` : ''}
      ${last?.lostAt ? `<div class="row"><span>처음 무너진 곳(붉은 표시)</span><b>${last.lostAt}</b></div>` : ''}
      <div class="muted">${this.attempts.length ? '시간은 밤 직전으로 되돌아갔습니다. 마을과 자원은 그대로이고, 짧은 낮이 한 번 더 흐른 뒤 밤이 옵니다.' : '짧은 낮 동안 짓고 대비하면 밤이 옵니다. 밤에는 웨이브가 끝까지 순서대로 옵니다.'} WASD·휠로 둘러볼 수 있습니다.</div>
      <div class="acts"><button class="btn" data-a="back">문턱으로</button><button class="btn primary" data-a="go">시험 받기</button></div>`;
    this.q('orbp').querySelector('[data-a="back"]').onclick = () => { this.restoreCam(); this.enterCamp(); };
    this.q('orbp').querySelector('[data-a="go"]').onclick = () => this.startTrial();
  }

  restoreCam() {
    const w = this.g.world;
    if (!this.saveCam) return;
    w.distance = this.saveCam.d;
    w.target.copy(this.saveCam.t);
    this.saveCam = null;
  }

  toVillage(start = true) {
    const g = this.g;
    this.restoreCam();
    this.mode = 'village';
    this.el.classList.remove('on', 'orb');
    g.ui.el.style.display = '';
    g.ui.gui?.show();
    g.world.canvas.style.cursor = '';
    if (!start) return;
    g.dayFactor = g.dayTarget = 1;
  }

  // 시험 받기: 짧은 낮이 흐르고(쌓이는 성장), 밤에 막은 웨이브 다음부터 온다
  startTrial() {
    const g = this.g;
    this.toVillage();
    this.dayMark = { wood: g.metrics.gather.citizen.wood, stone: g.metrics.gather.citizen.stone, ether: g.res.ether, t: g.t };
    g.startDay(this.started ? g.day + 1 : 1);
    this.started = true;
    g.ui.banner(`${this.attempts.length + 1}번째 도전`, this.cleared ? `웨이브 ${this.cleared + 1}부터 · 낮 ${Math.round(g.p.dayLength)}초 동안 대비하세요` : `낮 ${Math.round(g.p.dayLength)}초 동안 대비하세요 · 밤이 되면 웨이브가 끝까지 옵니다`);
  }

  // ---------- 밤: 웨이브가 순서대로 ----------
  startNight() {
    const g = this.g;
    if (g.phase === 'night') return;
    g.cancelPlacing();
    g.phase = 'night';
    g.dayTarget = 0;
    if (this.marker) { g.scene.remove(this.marker); this.marker = null; }
    // 되돌릴 자리(밤 직전): 건물 목록과 자리
    this.snap = g.buildings.filter((b) => !b.def.biome).map((b) => ({ ref: b, type: b.type, pos: b.pos.clone() }));
    this.etherAtNight = g.res.ether;
    this.killEtherAtNight = g.etherFrom.kill;
    this.levelAtNight = g.level;
    g.night = {
      day: g.day, start: g.t, wave: this.cleared - 1, gap: 0, spawnLeft: 0, total: 0, packs: [], mix: null, left: null, spawnInterval: 1, spawnTimer: 0,
      hp: 0, dmg: g.p.enemyDmg, damage: 0, lost: 0, reached: 0, killsPlayer: 0, killsTower: 0, killsChain: 0, killsTroop: 0, troopLost: 0,
      byType: {}, firstLost: null, waveFrom: this.cleared,
    };
    g.powers.nightStart();
    g.hands.nightStart();
    g.events.nightStart();
    g.thieves.nightStart(g.day);
    const rec = g.metrics.days[g.metrics.days.length - 1];
    if (rec) rec.nightStart = g.t;
    g.metrics.log(g.t, 'nightStart', { day: g.day, wave: this.cleared, dayLeft: Math.max(0, Math.round(g.dayTimer)) });
    this.beginWave(this.cleared);
  }

  beginWave(i) {
    const g = this.g;
    const n = g.night;
    const W = this.waves[i];
    n.wave = i;
    n.mix = { ...W.mix };
    n.left = { ...W.mix };
    n.total = mixCount(W.mix);
    const bigs = Object.keys(W.mix).filter((k) => k === 'giant' || k === 'boss');
    n.packs = buildPacks(Object.fromEntries(Object.entries(W.mix).filter(([k]) => !bigs.includes(k))), g.rng);
    n.spawnLeft = n.total - bigs.reduce((a, k) => a + W.mix[k], 0);
    n.spawnInterval = (14 + i * 1.6) / Math.max(1, n.packs.length);
    n.spawnTimer = 0;
    n.waveStart = g.t;
    // 웨이브마다 적이 단단해진다(첫 판 기록: 종류 능력치가 고정이라 12웨이브를 피해 7만 받고 한 번에 통과)
    // 인크레멘탈: 첫 도전은 웨이브 1에서 무너지고, 쌓은 힘으로 한 웨이브씩 더 간다. 센 적일수록 에테론·경험치도 더 준다
    n.hpMult = (g.p.trialHpBase ?? 1) * Math.pow(g.p.trialHpGrowth ?? 1.3, i);
    n.dmgMult = (g.p.trialDmgBase ?? 1) * Math.pow(g.p.trialDmgGrowth ?? 1.12, i);
    n.rewardMult = Math.pow(n.hpMult, g.p.trialRewardExp ?? 0.5);
    for (const k of bigs) for (let j = 0; j < W.mix[k]; j++) this.spawnFar(k);
    g.metrics.log(g.t, 'wave', { wave: i + 1 });
    if (bigs.length) g.ui.banner(`웨이브 ${i + 1} / ${this.waves.length} · 보스`, `${ENEMY_TYPES[bigs[0]].name}${josa(ENEMY_TYPES[bigs[0]].name, '이', '가')} 멀리서 깨어나 걸어옵니다`);
    else g.ui.banner(`웨이브 ${i + 1} / ${this.waves.length}`, mixText(W.mix));
  }

  // 보스는 마을에서 멀리(길 끝 쪽)에서 깨어나 천천히 걸어온다
  spawnFar(type) {
    const g = this.g;
    const n = g.night;
    n.left[type] = Math.max(0, (n.left[type] || 0) - 1);
    g.seenTypes = g.seenTypes || new Set();
    if (!g.seenTypes.has(type)) { g.seenTypes.add(type); (g.introQ = g.introQ || []).push(type); }
    const far = Math.min(g.world.half - 6, 72);
    let x;
    let z;
    const paths = g.terrain?.paths;
    if (paths?.length) {
      const path = paths[Math.floor(g.rng() * paths.length)];
      const pt = path.find((q) => Math.hypot(q.x, q.z) >= far) || path[path.length - 1];
      x = pt.x;
      z = pt.z;
    } else {
      const a = g.rng() * Math.PI * 2;
      x = Math.cos(a) * far;
      z = Math.sin(a) * far;
    }
    const pos = new THREE.Vector3(x, 0, z);
    if (g.terrain) { const o = g.terrain.nearestOpen(x, z); pos.set(o.x, 0, o.z); }
    g.spawnEnemy(n, pos, false, type);
    g.ui.toast(`${ENEMY_TYPES[type].name}${josa(ENEMY_TYPES[type].name, '이', '가')} ${dirOf(pos.x, pos.z)}에서 다가옵니다`);
  }

  updateNight(dt) {
    const g = this.g;
    const n = g.night;
    if (n.gap > 0) {
      n.gap -= dt;
      if (n.gap <= 0) this.beginWave(n.wave + 1);
      return;
    }
    if (n.spawnLeft > 0) {
      n.spawnTimer -= dt;
      if (n.spawnTimer > 0) return;
      n.spawnTimer = n.spawnInterval;
      const pk = n.packs.shift();
      if (pk) { n.spawnLeft -= pk.size; g.spawnTyped(pk.type, pk.size); } else n.spawnLeft = 0;
      return;
    }
    if (g.enemies.length) return;
    // 웨이브를 막았다: 진척을 남긴다
    this.cleared = n.wave + 1;
    this.best = Math.max(this.best, this.cleared);
    g.metrics.log(g.t, 'waveClear', { wave: this.cleared, sec: Math.round(g.t - n.waveStart) });
    if (this.cleared >= this.waves.length) { this.success(); return; }
    n.gap = 6;
    const next = this.waves[this.cleared];
    g.ui.toast(`웨이브 ${this.cleared} 막음 · 다음: ${next.boss ? '보스 · ' : ''}${mixText(next.mix)}`);
  }

  // 무너진 건물 기록(처음 무너진 곳)
  onLost(b) {
    const n = this.g.night;
    if (n && !n.firstLost) n.firstLost = { type: b.type, name: b.def.name, x: b.pos.x, z: b.pos.z, wave: n.wave + 1 };
  }

  // ---------- 실패: 결과 → 밤 직전으로 되돌림 → 문턱 ----------
  fail() {
    const g = this.g;
    if (this.failing || !g.night) return;
    this.failing = true;
    const n = g.night;
    g.recordNight();
    const a = this.report(n, false);
    this.attempts.push(a);
    g.metrics.log(g.t, 'trialFail', { reached: a.reached, cleared: a.cleared });
    const prev = this.attempts.length > 1 ? this.attempts[this.attempts.length - 2].cleared : 0;
    const gain = a.cleared - prev;
    const top = a.topFoe;
    const m = g.ui.openModal(`
      <h2>시험 실패 · ${this.attempts.length}번째 도전</h2>
      <div class="muted">마을 회관이 무너졌습니다. 신의 권능으로 시간이 밤 직전으로 되돌아갑니다.</div>
      <div class="settle">
        <div class="row"><span>막은 웨이브</span><b>${a.cleared} / ${this.waves.length}${this.attempts.length > 1 ? ` <span style="color:${gain > 0 ? 'var(--good)' : 'var(--muted)'}">(지난번보다 ${gain >= 0 ? '+' : ''}${gain})</span>` : ''}</b></div>
        <div class="row"><span>무너진 때</span><b>웨이브 ${a.reached}${this.waves[a.reached - 1]?.boss ? '(보스)' : ''}</b></div>
        <div class="row"><span>처음 무너진 곳</span><b>${a.lostAt || '-'}</b></div>
        <div class="row"><span>건물을 가장 많이 부순 적</span><b>${top ? `${ENEMY_TYPES[top.type].name} · 피해 ${top.dmg}` : '-'}</b></div>
        <div class="row"><span>무너진 건물 · 잃은 병사</span><b>${a.lost} · ${a.troopLost}</b></div>
        <div class="row"><span>처치 손·번개 : 망루 : 병사</span><b>${a.killsHand} : ${a.killsTower} : ${a.killsTroop}</b></div>
        <div class="row"><span>시민이 캔 나무 · 돌(이번 낮과 밤)</span><b><span style="color:var(--wood)">${a.wood}</span> · <span style="color:var(--stone)">${a.stone}</span></b></div>
        <div class="row total"><span>거둔 에테론(남습니다)</span><b style="color:var(--ether)">+${a.ether}</b></div>
      </div>
      <div class="muted" style="margin-top:8px">남는 것: 마을(건물이 밤 직전대로 다시 섬) · 자원 · 에테론 · 레벨과 권능 · 막은 웨이브. 다음에는 <b>웨이브 ${this.cleared + 1}</b>부터 옵니다.</div>
      <div class="actions"><button class="btn primary" data-a="camp">문턱으로 돌아가기</button></div>
    `, { closable: false });
    m.querySelector('[data-a="camp"]').addEventListener('click', () => {
      g.ui.closeModal();
      this.rewind(a);
      this.say = this.agentLine(a, gain);
      this.enterCamp();
      this.failing = false;
    });
  }

  agentLine(a, gain) {
    const top = a.topFoe ? ENEMY_TYPES[a.topFoe.type].name : null;
    const first = a.lostName ? ` ${a.lostName}${josa(a.lostName, '이', '가')} 먼저 무너졌다.` : '';
    const more = this.attempts.length > 1 ? (gain > 0 ? ` 지난번보다 ${gain}웨이브 더 버텼다.` : ' 아직 지난번을 넘지 못했다.') : '';
    return `그대는 웨이브 ${a.cleared}까지 막았다.${more}${first}${top ? ` ${top}${josa(top, '이', '가')} 가장 많이 부수었다.` : ''} 강해져서 다시 가라.`;
  }

  report(n, ok) {
    const g = this.g;
    const top = Object.entries(n.byType || {}).sort((a, b) => b[1] - a[1])[0];
    const f = n.firstLost;
    const cg = g.metrics.gather.citizen;
    return {
      ok, day: g.day, from: n.waveFrom + 1, reached: n.wave + 1, cleared: ok ? this.waves.length : this.cleared,
      lostAt: f ? `${dirOf(f.x, f.z)} ${f.name}(웨이브 ${f.wave})` : null, lostName: f ? `${dirOf(f.x, f.z)} ${f.name}` : null, lostPos: f ? { x: f.x, z: f.z } : null,
      topFoe: top ? { type: top[0], dmg: Math.round(top[1]) } : null,
      lost: n.lost, troopLost: n.troopLost, killsHand: n.killsPlayer + n.killsChain, killsTower: n.killsTower, killsTroop: n.killsTroop,
      wood: Math.round(cg.wood - (this.dayMark?.wood || 0)), stone: Math.round(cg.stone - (this.dayMark?.stone || 0)),
      ether: Math.round(g.etherFrom.kill - (this.killEtherAtNight ?? g.etherFrom.kill)), level: g.level, // ether: 밤 동안 처치로 거둔 것(쓴 것과 상관없이)
      nightSec: Math.round(g.t - n.start),
      buildings: g.buildings.filter((b) => !b.def.biome).length, citizens: g.citizens.length,
    };
  }

  // 시간을 밤 직전으로: 적을 거두고, 무너진 건물을 그 자리에 다시 세우고, 체력·병사를 채운다
  rewind(a) {
    const g = this.g;
    for (const e of g.enemies) { e.dead = true; if (e.mesh?.parent) g.scene.remove(e.mesh, e.bar); }
    g.enemies.length = 0;
    g.spits = [];
    g.introQ = [];
    for (const s of this.snap || []) {
      if (s.ref.dead || !g.buildings.includes(s.ref)) {
        const b = g.addBuilding(s.type, s.pos, true);
        if (s.type === 'townhall') g.townhall = b;
        s.ref = b;
      } else {
        s.ref.hp = s.ref.maxHp;
      }
    }
    g.night = null;
    g.phase = 'day';
    g.dayTimer = g.p.dayLength;
    g.dayFactor = g.dayTarget = 1;
    g.world.setDayFactor(1);
    g.flowDirty = true;
    g.recompute();
    const homes = g.buildings.filter((b) => b.built && b.type === 'barracks');
    while (homes.length && g.troops.size() < g.troops.cap()) g.troops.add(homes[g.troops.size() % homes.length], false);
    for (const s of g.troops.list) s.hp = s.maxHp;
    // 처음 무너진 곳에 붉은 표시(오브로 볼 때 보인다)
    if (a?.lostPos) {
      const grp = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 40), new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthTest: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 5;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 9, 8), new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.5 }));
      pillar.position.y = 4.5;
      grp.add(ring, pillar);
      grp.position.set(a.lostPos.x, g.hAt(a.lostPos.x, a.lostPos.z) + 0.1, a.lostPos.z);
      g.scene.add(grp);
      this.marker = grp;
    }
    g.metrics.log(g.t, 'rewind', { cleared: this.cleared });
  }

  // ---------- 성공 ----------
  success() {
    const g = this.g;
    const n = g.night;
    g.recordNight();
    const a = this.report(n, true);
    this.attempts.push(a);
    g.metrics.log(g.t, 'trialPass', { attempts: this.attempts.length });
    g.night = null;
    g.phase = 'dawn';
    g.dayTarget = 0.6;
    const m = g.ui.openModal(`
      <h2>시험 통과</h2>
      <div class="muted">신의 대리인: "그대의 마을은 밤을 끝까지 견뎠다. ${this.attempts.length}번 만에 시험을 넘었다."</div>
      <div class="settle">
        <div class="row"><span>도전 횟수</span><b>${this.attempts.length}번</b></div>
        <div class="row"><span>도전마다 막은 웨이브</span><b>${this.attempts.map((x) => x.cleared).join(' → ')}</b></div>
        <div class="row"><span>마을</span><b>건물 ${a.buildings}채 · 시민 ${a.citizens}명 · 레벨 ${a.level}</b></div>
        <div class="row"><span>이번 밤 처치 손·번개 : 망루 : 병사</span><b>${a.killsHand} : ${a.killsTower} : ${a.killsTroop}</b></div>
        <div class="row total"><span>이번 밤 거둔 에테론</span><b style="color:var(--ether)">+${a.ether}</b></div>
      </div>
      <div class="unlocks"><b>해금</b>
        <div>· 다음 시험: <b>산골 마을</b>(새 지형 · 오크 · 하피 · 보스 산 거인) — 이 프로토타입은 첫 시험까지입니다</div>
        <div>· 강화 트리와 권능은 다음 시험으로 이어집니다</div>
      </div>
      <div class="actions"><button class="btn primary" data-a="end">결과와 설문으로</button></div>
    `, { closable: false });
    m.querySelector('[data-a="end"]').addEventListener('click', () => { g.ui.closeModal(); g.finish('victory'); });
  }

  // ---------- 화면 글 ----------
  progressText() {
    return `시험 1 · 숲의 마을 · 막은 웨이브 ${this.cleared}/${this.waves.length} · 도전 ${this.attempts.length}번`;
  }

  title() {
    const g = this.g;
    if (g.phase === 'night' && g.night) return `${this.attempts.length + 1}번째 도전 · 웨이브 ${g.night.wave + 1} / ${this.waves.length}`;
    return `${this.attempts.length + 1}번째 도전 · 낮`;
  }

  timeText() {
    const g = this.g;
    if (g.phase === 'day') return `밤까지 ${Math.ceil(g.dayTimer)}초 · 밤에 웨이브 ${this.cleared + 1}부터 (N: 바로 밤)`;
    if (g.phase === 'night' && g.night) return g.night.gap > 0 ? `다음 웨이브까지 ${Math.ceil(g.night.gap)}초` : `남은 적 ${g.enemies.length + g.night.spawnLeft}`;
    return '';
  }

  // 낮에는 다음(밤 첫) 웨이브, 밤에는 지금 웨이브
  foeMix() {
    const g = this.g;
    if (g.phase === 'night' && g.night?.mix) return g.night.gap > 0 ? this.waves[g.night.wave + 1]?.mix : g.night.mix;
    return this.waves[this.cleared]?.mix;
  }

  foeHead() {
    const g = this.g;
    if (g.phase === 'night' && g.night) return g.night.gap > 0 ? `다음: 웨이브 ${g.night.wave + 2}` : `웨이브 ${g.night.wave + 1}의 적`;
    return `밤 첫 웨이브(${this.cleared + 1})의 적`;
  }

  summary() {
    return { attempts: this.attempts, cleared: this.cleared, best: this.best, waves: this.waves.length };
  }

  // ---------- 문턱 입력·그리기 ----------
  pointer(e) {
    if (this.mode !== 'camp') return;
    const r = this.g.world.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  pick() {
    this.ray.setFromCamera(this.ndc, this.cam);
    const hits = this.ray.intersectObjects([this.orb, this.agent], true);
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o.parent && o !== this.orb && o !== this.agent) o = o.parent;
    return o === this.orb ? 'orb' : o === this.agent ? 'agent' : null;
  }

  click(e) {
    if (this.mode !== 'camp' || e.button !== 0 || this.g.ui.modal) return;
    this.pointer(e);
    const h = this.pick();
    if (h === 'orb') this.openOrb();
    if (h === 'agent') {
      this.say = '쌓은 에테론으로 강해지라. 시험은 몇 번이고 다시 받을 수 있다.';
      this.q('say').textContent = this.say;
      this.g.ui.openTree(false);
    }
  }

  frame(dt) {
    const g = this.g;
    const w = g.world;
    this.t += dt;
    if (this.mode === 'orb') {
      w.update(dt);
      if (g.enemyView) g.enemyView.render([], w.camera.quaternion);
      if (this.marker) this.marker.children[0].material.opacity = 0.6 + 0.3 * Math.sin(this.t * 4);
      w.render();
      return;
    }
    // 문턱
    const t = this.t;
    this.cam.aspect = w.width / w.height;
    this.cam.updateProjectionMatrix();
    const far = this.cam.aspect < 1.2 ? 14 : 12; // 좁은 화면에서는 조금 더 물러선다
    this.cam.position.set(Math.sin(t * 0.12) * 0.8, 4.6 + Math.sin(t * 0.3) * 0.08, far);
    this.cam.lookAt(0, 2.2, 0);
    const o = this.orb.userData;
    o.ball.position.y = o.core.position.y = o.glow.position.y = o.cy + Math.sin(t * 1.4) * 0.05;
    const hov = g.ui.modal ? null : this.pick();
    if (hov !== this.hover) { this.hover = hov; w.canvas.style.cursor = hov ? 'pointer' : ''; }
    o.orbMat.emissiveIntensity = (hov === 'orb' ? 1.9 : 1.1) + 0.25 * Math.sin(t * 2.2);
    o.core.scale.setScalar(1 + 0.08 * Math.sin(t * 3.1));
    o.glow.scale.setScalar((hov === 'orb' ? 5 : 4) + 0.3 * Math.sin(t * 2.2));
    o.light.intensity = hov === 'orb' ? 9 : 6;
    this.orb.rotation.y = t * 0.05;
    const ag = this.agent.userData;
    this.agent.position.y = 0.05 + Math.sin(t * 0.9) * 0.05;
    ag.trimMat.opacity = hov === 'agent' ? 1 : 0.6 + 0.15 * Math.sin(t * 1.7);
    ag.robe.emissive.setHex(hov === 'agent' ? 0x2a1648 : 0x0c0614);
    this.rune.material.opacity = 0.45 + 0.12 * Math.sin(t * 0.8);
    const mp = this.motes.geometry.attributes.position;
    for (let i = 0; i < mp.count; i++) { let y = mp.getY(i) + dt * 0.25; if (y > 10) y = -2; mp.setY(i, y); }
    mp.needsUpdate = true;
    w.renderer.render(this.scene, this.cam);
    this.q('eth').textContent = Math.floor(g.res.ether);
    this.place('lorb', this.orb.position.clone().setY(o.top));
    this.place('lagent', this.agent.position.clone().setY(ag.top + 0.1));
    this.place('say', this.agent.position.clone().setY(ag.top + 1.25));
    this.q('lorb').classList.toggle('hot', hov === 'orb');
    this.q('lagent').classList.toggle('hot', hov === 'agent');
    g.ui.muteBtn && (this.el.querySelector('[data-a="mute"]').textContent = g.ui.muteBtn.textContent || '소리');
  }

  place(k, v) {
    const p = v.project(this.cam);
    const el = this.q(k);
    const x = ((p.x + 1) / 2) * this.g.world.width;
    el.style.left = `${k === 'say' ? Math.max(160, Math.min(x, this.g.world.width - 160)) : x}px`; // 말풍선은 화면 안에
    el.style.top = `${((1 - p.y) / 2) * this.g.world.height}px`;
  }

  dispose() {
    const c = this.g.world.canvas;
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerdown', this.onDown);
    this.el.remove();
  }
}

function glowTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.25, 'rgba(200,160,255,0.45)');
  gr.addColorStop(1, 'rgba(120,60,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
