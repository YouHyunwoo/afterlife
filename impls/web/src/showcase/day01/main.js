// Day01 After 쇼케이스: 기법을 하나의 장면에서 켜고 끄며 비교한다. 진입: showcase-day01.html
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { buildWorld, buildTerrainGeometry, buildWaterGeometry, WORLD, PAL } from './world.js';
import { NONE } from './hydro.js';
import {
  buildGrass, treeLayout, rockFragments, dissolveMaterial, damageMark, smokeSystem, updateSmoke,
  dustSystem, spawnDust, stepDust, ringPool, spawnRing, stepRings, waterMaterial, terrainMaterial, leafTexture,
} from './fx.js';

const $ = (id) => document.getElementById(id);
const state = {
  pixel: true, night: false, wind: true, leafRandom: true, snow: false, water: true,
  rockMode: 'dissolve', marks: true, dust: true, smoke: true, bloom: true,
  seed: 7, freq: 0.045, ridge: 0.9, threshold: 70,
};

// ── 렌더러 · 카메라 ──
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setClearColor(0x141a26);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x141a26);
// 확대·이동: 휠 또는 +/- 로 확대(커서 위치 기준), 화살표 키로 이동, 0으로 초기화
const BASE_FRUSTUM = 66;
const OFFSET = new THREE.Vector3(70, 62, 70);
const view = { zoom: 1, target: new THREE.Vector3() };
const camera = new THREE.OrthographicCamera(-BASE_FRUSTUM, BASE_FRUSTUM, BASE_FRUSTUM, -BASE_FRUSTUM, 0.1, 500);
function applyCamera() {
  camera.position.copy(view.target).add(OFFSET);
  camera.lookAt(view.target);
  const f = BASE_FRUSTUM / view.zoom;
  const a = window.innerWidth / window.innerHeight;
  camera.left = -f * a; camera.right = f * a; camera.top = f; camera.bottom = -f;
  camera.updateProjectionMatrix();
}
applyCamera();

const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a3a28, 1.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 1.9);
sun.position.set(-30, 60, 20);
scene.add(sun);

// 공용 쉐이더 값(Day01의 전역 셰이더 값에 해당)
const U = {
  uTime: { value: 0 }, uWind: { value: 1 }, uSnow: { value: 0 }, uWave: { value: 0.12 },
  uDeep: { value: new THREE.Color(0x1f4f8a) }, uShallow: { value: new THREE.Color(0x4fa6d8) },
  uFoam: { value: new THREE.Color(0xf2fbff) }, uNight: { value: 0 }, uFoamOn: { value: 1 },
};

let world, terrainMesh, waterMesh, grass, trees = [], rocks = [], marks = [], hovering = null;
let leafInst = null, treeTrunk = null;
const treeOf = [];
const _M0 = new THREE.Matrix4(), _M = new THREE.Matrix4(), _R = new THREE.Matrix4(), _L = new THREE.Matrix4();

// 나무 행렬 갱신: 밑동을 축으로 쓰러짐, 잎 카드는 랜덤 회전(G 끄면 고정 방향)
function updateTrees() {
  if (!treeTrunk) return;
  trees.forEach((t, k) => {
    _M0.makeTranslation(t.x, t.y, t.z);
    _R.makeRotationZ(-t.fell * (Math.PI / 2) * 0.95);
    _M0.multiply(_R);
    _L.makeTranslation(0, 0.7, 0);
    treeTrunk.setMatrixAt(k, _M.copy(_M0).multiply(_L));
    t.layout.forEach((c, i) => {
      _L.makeTranslation(c.pos[0], c.pos[1], c.pos[2]);
      _R.makeRotationY(state.leafRandom ? c.rot : c.fixed);
      _L.multiply(_R);
      leafInst.setMatrixAt(t.base + i, _M.copy(_M0).multiply(_L));
    });
  });
  treeTrunk.instanceMatrix.needsUpdate = true;
  leafInst.instanceMatrix.needsUpdate = true;
}
const root = new THREE.Group();
scene.add(root);

// 밤 전용 발광(창문·수정): HDR 값(1 초과)이 Bloom에 잡힌다. 낮에는 원래 색.
const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd58a });
const crystalMat = new THREE.MeshBasicMaterial({ color: 0x6fe6ff });
const cabinGroup = new THREE.Group();
scene.add(cabinGroup);
const smoke = smokeSystem(70);
scene.add(smoke);
const dust = dustSystem(140);
scene.add(dust);
const rings = ringPool(scene);

function buildCabin() {
  const wall = new THREE.MeshLambertMaterial({ color: 0xe8d9b5 });
  const beam = new THREE.MeshLambertMaterial({ color: 0x6a4a2c });
  const roof = new THREE.MeshLambertMaterial({ color: 0xb8422c });
  const stone = new THREE.MeshLambertMaterial({ color: 0x8a8f96 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.6), wall);
  body.position.y = 1.1;
  const r1 = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.6, 4), roof);
  r1.rotation.y = Math.PI / 4; r1.position.y = 3.0;
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.6, 0.5), stone);
  chimney.position.set(0.9, 3.4, -0.6);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), windowMat);
  win.position.set(1.61, 1.4, 0.5); win.rotation.y = Math.PI / 2;
  const win2 = win.clone(); win2.position.z = -0.5;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.3), beam);
  door.position.set(1.61, 0.7, 0); door.rotation.y = Math.PI / 2;
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.3, 3.0), stone);
  base.position.y = 0.15;
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), crystalMat);
  crystal.position.set(-2.6, 1.0, 1.8);
  const beams = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.15, 2.7), beam);
  beams.position.y = 2.25;
  cabinGroup.add(body, r1, chimney, win, win2, door, base, crystal, beams);
  cabinGroup.userData.crystal = crystal;
  cabinGroup.userData.chimney = chimney;
}

function placeCabin() {
  // 가장 평평하고 육지인 곳에 집을 놓는다
  let best = null, bestScore = -1e9;
  const n = world.n;
  for (let j = 10; j < n - 10; j += 6) for (let i = 10; i < n - 10; i += 6) {
    const k = j * n + i;
    if (world.water[k] > NONE || world.bed[k] < 0.8 || world.bed[k] > 2.0) continue;
    const s = Math.abs(world.bed[k] - world.bed[k + 1]) + Math.abs(world.bed[k] - world.bed[k + n]);
    const sc = -s + world.river[k] * -5;
    if (sc > bestScore) { bestScore = sc; best = [i, j, k]; }
  }
  if (!best) best = [n / 2 | 0, n / 2 | 0, (n / 2 | 0) * n + (n / 2 | 0)];
  const [i, j, k] = best;
  const x = (i / (n - 1)) * WORLD.size - WORLD.size / 2;
  const z = (j / (n - 1)) * WORLD.size - WORLD.size / 2;
  cabinGroup.position.set(x, world.bed[k], z);
  cabinGroup.rotation.y = 0.4;
  smoke.userData.origin.set(x + 0.9, world.bed[k] + 3.8, z - 0.6);
}

// ── 세계 구성(시드·파라미터가 바뀌면 다시 만든다) ──
function clearWorld() {
  while (root.children.length) {
    const o = root.children.pop();
    o.traverse((c) => { if (c.geometry) c.geometry.dispose(); });
  }
  trees = []; rocks = []; marks = [];
}

function build() {
  clearWorld();
  if (!cabinGroup.children.length) buildCabin();
  world = buildWorld(state.seed, { freq: state.freq, ridge: state.ridge, threshold: state.threshold });
  const tg = buildTerrainGeometry(world);
  terrainMesh = new THREE.Mesh(tg, terrainMaterial({ uSnow: U.uSnow }));
  root.add(terrainMesh);
  const wg = buildWaterGeometry(world);
  waterMesh = new THREE.Mesh(wg, waterMaterial(U));
  waterMesh.renderOrder = 2;
  root.add(waterMesh);
  grass = buildGrass(world, { uTime: U.uTime, uWind: U.uWind }, 9000);
  root.add(grass);

  // 나무: 몸통과 잎 카드를 각각 인스턴싱 한 번으로 그린다(드로콜 절약)
  const rnd = world.rnd;
  const spots = [];
  let tries = 0;
  while (spots.length < 110 && tries < 9000) {
    tries++;
    const i = Math.floor(rnd() * world.n * world.n);
    if (world.water[i] > NONE || world.bed[i] < 0.6 || world.bed[i] > 2.2 || world.river[i]) continue;
    const x = (i % world.n) / (world.n - 1) * world.size - world.size / 2;
    const z = Math.floor(i / world.n) / (world.n - 1) * world.size - world.size / 2;
    if (Math.hypot(x - cabinGroup.position.x, z - cabinGroup.position.z) < 5) continue;
    spots.push({ x, y: world.bed[i], z });
  }
  const CARDS = 9;
  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.2, 1.4, 6),
    new THREE.MeshLambertMaterial({ color: 0x6b4a2b }), spots.length);
  leafInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 1.7),
    new THREE.MeshLambertMaterial({ map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide }), spots.length * CARDS);
  const tint = new THREE.Color();
  trees = spots.map((s, k) => ({ ...s, base: k * CARDS, fell: 0, layout: treeLayout(rnd, CARDS), trunk: k }));
  trees.forEach((t, k) => {
    t.layout.forEach((c, i) => {
      treeOf[t.base + i] = k;
      const v = 0.85 + rnd() * 0.3;
      leafInst.setColorAt(t.base + i, tint.setRGB(v, v * 1.02, v * 0.9));
    });
  });
  trunkInst.userData.trees = trees;
  leafInst.userData.trees = trees;
  treeTrunk = trunkInst;
  root.add(trunkInst, leafInst);
  updateTrees();

  let rk = 0; tries = 0;
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x7d8794 });
  while (rk < 34 && tries < 6000) {
    tries++;
    const i = Math.floor(rnd() * world.n * world.n);
    if (world.water[i] > NONE || world.bed[i] < 0.3 || world.river[i]) continue;
    const x = (i % world.n) / (world.n - 1) * world.size - world.size / 2;
    const z = Math.floor(i / world.n) / (world.n - 1) * world.size - world.size / 2;
    const r = rockFragments(x, world.bed[i], z, rnd, rockMat, 5);
    root.add(r);
    rocks.push(r);
    rk++;
  }
  placeCabin();
  applyToggles();
  updateStats();
}

// ── 토글 적용 ──
function applyToggles() {
  U.uWind.value = state.wind ? 1 : 0;
  U.uSnow.value = state.snow ? 1 : 0;
  U.uNight.value = state.night ? 1 : 0;
  U.uFoamOn.value = state.water ? 1 : 0;
  waterMesh.visible = state.water;
  scene.background.set(state.night ? 0x070a12 : 0x141a26);
  hemi.intensity = state.night ? 0.25 : 1.25;
  sun.intensity = state.night ? 0.2 : 1.9;
  windowMat.color.set(state.night ? new THREE.Color(1.8, 1.55, 1.25) : new THREE.Color(0xffd58a));
  crystalMat.color.set(state.night ? new THREE.Color(3.5 * 0.43, 3.5 * 0.9, 3.5) : new THREE.Color(0x6fe6ff));
  smoke.visible = state.smoke;
  dust.visible = state.dust;
  updateTrees();
  renderer.toneMappingExposure = 1;
  bloom.enabled = state.bloom && state.night;
  setSize();
  $('st-night').textContent = state.night ? '밤' : '낮';
}

// ── 픽셀 표현: 저해상도로 그린 뒤 확대한다(P) ──
const PIXEL_K = 4;
function setSize() {
  const W = window.innerWidth, H = window.innerHeight;
  const k = state.pixel ? PIXEL_K : 1;
  renderer.setPixelRatio(1);
  renderer.setSize(Math.ceil(W / k), Math.ceil(H / k), false);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  canvas.style.imageRendering = state.pixel ? 'pixelated' : 'auto';
  composer.setSize(Math.ceil(W / k), Math.ceil(H / k));
  bloom.setSize(Math.ceil(W / k), Math.ceil(H / k));
  applyCamera();
}

// ── 후처리: 밤에만 Bloom(창문·수정 HDR 발광) ──
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.6, 1.15);
composer.addPass(bloom);

// ── 입력 ──
const ray = new THREE.Raycaster();
const mouse = new THREE.Vector2(9, 9);
let moved = 0, lastHit = null;
window.addEventListener('mousemove', (e) => {
  mouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
});
window.addEventListener('click', (e) => {
  mouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  if (state.marks) {
    const hit = ray.intersectObject(terrainMesh, false)[0] || null;
    if (hit) {
      const m = damageMark(hit.point.x, hit.point.y, hit.point.z, Math.random);
      root.add(m); marks.push(m);
      if (marks.length > 60) { const o = marks.shift(); root.remove(o); }
    }
  }
  const tHit = ray.intersectObjects([leafInst, treeTrunk], false)[0];
  if (tHit && tHit.instanceId !== undefined) {
    const k = tHit.object === leafInst ? treeOf[tHit.instanceId] : tHit.instanceId;
    const t = trees[k];
    if (t && t.fell === 0) t.fell = 1e-3;
  }
  const rHit = ray.intersectObjects(rocks, true)[0];
  if (rHit) {
    const r = rHit.object.parent;
    if (r && r.userData.state === 'idle') {
      r.userData.state = 'break';
      r.userData.t = 0;
      r.userData.frags.forEach((f) => {
        f.material = state.rockMode === 'dissolve' ? dissolveMaterial(0x7d8794) : f.material;
        f.userData.v.set((Math.random() - 0.5) * 1.6, 1.2 + Math.random(), (Math.random() - 0.5) * 1.6);
      });
    }
  }
});

// 휠 확대: 커서가 가리키는 지면 점이 화면에서 제자리에 남도록 target을 옮긴다
function zoomAt(factor, cx, cy) {
  const before = worldAtScreen(cx, cy);
  view.zoom = Math.min(10, Math.max(0.6, view.zoom * factor));
  applyCamera();
  const after = worldAtScreen(cx, cy);
  if (before && after) view.target.add(before.sub(after));
  applyCamera();
}
// 화면 좌표 → 지면(y=0 근사) 좌표
function worldAtScreen(cx, cy) {
  const m = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
  const r = new THREE.Raycaster();
  r.setFromCamera(m, camera);
  const p = new THREE.Vector3();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  return r.ray.intersectPlane(plane, p) ? p : null;
}
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
}, { passive: false });

document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const pan = 4 / view.zoom;
  if (k === '+' || k === '=') { zoomAt(1.25, window.innerWidth / 2, window.innerHeight / 2); return; }
  if (k === '-' || k === '_') { zoomAt(0.8, window.innerWidth / 2, window.innerHeight / 2); return; }
  if (k === '0') { view.zoom = 1; view.target.set(0, 0, 0); applyCamera(); return; }
  // 화면 기준 이동: 카메라 오른쪽·위 방향을 지면에 투영한다
  if (k === 'arrowleft' || k === 'arrowright' || k === 'arrowup' || k === 'arrowdown') {
    const right = new THREE.Vector3(1, 0, -1).normalize();
    const up = new THREE.Vector3(-1, 0, -1).normalize();
    const d = new THREE.Vector3();
    if (k === 'arrowleft') d.addScaledVector(right, -pan);
    if (k === 'arrowright') d.addScaledVector(right, pan);
    if (k === 'arrowup') d.addScaledVector(up, pan);
    if (k === 'arrowdown') d.addScaledVector(up, -pan);
    view.target.add(d);
    applyCamera();
    return;
  }
  const map = { p: 'pixel', n: 'night', g: 'leafRandom', h: 'hud' };
  if (k === 'h') { $('panel').classList.toggle('hide'); return; }
  if (k === 'r') { build(); return; }
  if (map[k] && map[k] !== 'hud') {
    state[map[k]] = !state[map[k]];
    syncChecks(); applyToggles();
  }
});

function syncChecks() {
  for (const el of document.querySelectorAll('[data-k]')) {
    const key = el.dataset.k;
    if (el.type === 'checkbox') el.checked = !!state[key];
  }
  $('rock-mode').value = state.rockMode;
}

// ── 패널 ──
function bindPanel() {
  for (const el of document.querySelectorAll('[data-k]')) {
    el.addEventListener('change', () => {
      const key = el.dataset.k;
      state[key] = el.type === 'checkbox' ? el.checked : el.value;
      applyToggles();
    });
  }
  $('rock-mode').addEventListener('change', (e) => { state.rockMode = e.target.value; });
  for (const id of ['seed', 'freq', 'ridge', 'threshold']) {
    $('w-' + id).value = state[id];
    $('w-' + id).addEventListener('change', (e) => {
      state[id] = Number(e.target.value);
    });
  }
  $('w-rebuild').addEventListener('click', build);
  $('w-rand').addEventListener('click', () => {
    state.seed = (Math.random() * 9999) | 0;
    $('w-seed').value = state.seed;
    build();
  });
}

// ── 통계 ──
let frames = 0, acc = 0, ms = 0;
function updateStats() {
  $('st-draw').textContent = renderer.info.render.calls;
  $('st-tri').textContent = (renderer.info.render.triangles / 1000).toFixed(0) + 'k';
  $('st-trees').textContent = trees.length;
  $('st-rocks').textContent = rocks.length;
  $('st-seed').textContent = state.seed;
}

// ── 루프 ──
const clock = new THREE.Clock();
let statT = 0;
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  U.uTime.value += dt;
  const t = U.uTime.value;

  // 흔들림 · 나무 쓰러짐
  let falling = false;
  for (const tr of trees) {
    if (tr.fell > 0 && tr.fell < 1) { tr.fell = Math.min(1, tr.fell + dt * 0.8); falling = true; }
  }
  if (falling) updateTrees();
  // 바위 파괴
  for (const r of rocks) {
    if (r.userData.state !== 'break') continue;
    r.userData.t += dt;
    const k = Math.min(1, r.userData.t / 1.6);
    r.userData.frags.forEach((f) => {
      const v = f.userData.v;
      if (state.rockMode === 'sink') {
        f.position.y -= dt * 0.9; f.scale.y = Math.max(0.05, f.scale.y - dt * 0.6);
      } else {
        f.position.addScaledVector(v, dt * 0.8);
        if (f.material.userData.prog) f.material.userData.prog.value = k;
      }
    });
    if (k >= 1) r.visible = false, r.userData.state = 'gone';
  }

  // 흙먼지 (마우스 이동 중에만) · 물 동심원
  raycastHover();
  if (hovering) {
    if (hovering.kind === 'ground' && state.dust && dust.visible) spawnDust(dust, hovering.p.x, hovering.p.y, hovering.p.z);
    if (hovering.kind === 'water' && state.water) {
      if (!lastHit || lastHit.distanceTo(hovering.p) > 0.45) {
        spawnRing(rings, hovering.p.x, hovering.p.y, hovering.p.z);
        lastHit = hovering.p.clone();
      }
    }
  }
  stepDust(dust, dt);
  stepRings(rings, dt);
  updateSmoke(smoke, t, smoke.userData.origin);
  const ch = cabinGroup.userData.crystal;
  if (ch) ch.rotation.y += dt;

  if (bloom.enabled) composer.render(); else renderer.render(scene, camera);

  frames++; acc += dt; ms += dt;
  statT += dt;
  if (statT > 0.5) {
    $('st-fps').textContent = (frames / statT).toFixed(0);
    $('st-ms').textContent = ((statT / frames) * 1000).toFixed(1);
    updateStats();
    frames = 0; statT = 0;
  }
  requestAnimationFrame(frame);
}

function raycastHover() {
  ray.setFromCamera(mouse, camera);
  if (mouse.x > 5) { hovering = null; return; }
  const h = ray.intersectObject(waterMesh, false)[0];
  if (h && h.point && waterMesh.visible) { hovering = { kind: 'water', p: h.point }; return; }
  const g = ray.intersectObject(terrainMesh, false)[0];
  hovering = g ? { kind: 'ground', p: g.point } : null;
}

window.addEventListener('resize', setSize);

bindPanel();
build();
setSize();
syncChecks();
applyToggles();
requestAnimationFrame(frame);
window.__showcase = { state, build, renderer, get scene() { return scene; }, get world() { return world; } };
