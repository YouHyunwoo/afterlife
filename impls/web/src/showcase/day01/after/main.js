// Day01 6단계(After_PixelForest) 원본 재구현 쇼케이스 진입점.
import * as THREE from 'three';
import { loadScene, assembleStage, buildTree, LAYER_CASTER, LAYER_OPAQUE } from './scene.js';
import {
  G, readPixels, terrainHeight, biomeAt, Biome, isWater, MAP,
  Pipeline, VisionTrail, VISION_RADIUS, DayNight, surfaceMaterial,
  WIND_DIR, createShoreline, loadGrassTextures, buildGrass, buildLeaves, Smoke,
  TerrainHover, enableHoverTerrain, HoverDust, GroundCursor, groundColorFn,
  Target, Impact, createHitColorSampler,
  AudioOutput, WorldAudio, Ambience,
} from '../style/index.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
scene.matrixWorldAutoUpdate = true;

const status = $('status');
status.textContent = '원본 장면 불러오는 중…';
const ctx = await loadScene();
const env = ctx.data.env;

// ── 장면 ──
const stageRoot = new THREE.Group(); stageRoot.name = 'Stage'; scene.add(stageRoot);
const stage = assembleStage(ctx, stageRoot); stage.root = stageRoot;
const shore = createShoreline(stage.tiles, isWater); // [E2]
shore.select(2);
for (const e of shore.entries) e.tile.userData.shore = true;
enableHoverTerrain(stage.tiles); // [H1]

const flat = new Set();
for (const t of stage.tiles) if ((ctx.data.meshes[t.userData.meshKey]?.name || '').endsWith('_Flat')) { const p = t.getWorldPosition(new THREE.Vector3()); flat.add(Math.floor(-p.x) + ',' + Math.floor(p.z)); }
const groundHeight = (p) => (flat.has(Math.floor(-p.x) + ',' + Math.floor(p.z)) ? 0 : terrainHeight(-p.x, p.z));

// ── 대상·눈 덮개·잎 ──
const tex = await loadGrassTextures();
const targetCtx = { data: ctx.data, groundHeight };
const targets = stage.targets.map((d) => new Target(d, stage, targetCtx));
for (const t of targets) for (const m of t.meshes) m.userData.hiddenByDefault = !m.visible;
for (const t of targets) { t.buildSnowCaps(ctx.data.materials); t.apply(0); }
let leafCount = 0;
// Day01StageEffects: 잎 카드는 Wood 대상에만 만든다(대상마다 최대 LeafCards 2000)
const leafSets = targets.filter((t) => t.wood).map((t) => { const l = buildLeaves(t, tex[2], 2000); leafCount += l.count; t.leaves = l; return l; });
const grass = buildGrass(stage, ctx, tex, readPixels(ctx.blendTex));
scene.add(grass.mesh);

// ── 도구·충격 ──
function buildTool(nodes) {
  const root = new THREE.Group();
  const objs = buildTree(nodes, ctx, root, (o) => {
    const key = o.userData.node.mats?.[0];
    o.material = surfaceMaterial(ctx.data.materials[key] || ctx.data.materials['Devlog/Youtube/Day01/Materials/AfterModels.mat'], {});
    o.layers.set(LAYER_OPAQUE); o.layers.enable(LAYER_CASTER);
  });
  objs[0].visible = true;
  root.visible = false;
  scene.add(root);
  return { root, impact: objs.find((o) => /^ImpactPoint/.test(o.name)) };
}
const tools = { axe: buildTool(ctx.data.tools.axe), pick: buildTool(ctx.data.tools.pick) };

// ── 카메라 ──
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, env.camera.near, env.camera.far);
const BASE_SIZE = env.camera.orthographicSize;
const OFFSET = new THREE.Vector3(...env.camera.offset);
const focus = new THREE.Vector3(0, env.camera.focusY, 0);
let zoom = 1;
const impact = new Impact(scene, tools, ctx.data.materials[ctx.data.chipMaterial], camera);

// ── 효과 ──
// [H0] 커서 자국: 칸 종류(0 풀/기타, 1 물, 2 모래, 3 눈)와 풀 흔들림 칸을 Day01 맵에서 읽는다
const hover = new TerrainHover({
  bounds: MAP,
  kindAt: (x, z) => { if (isWater(x, z)) return 1; const b = biomeAt(x, z); return b === Biome.Sand ? 2 : b === Biome.Snow ? 3 : 0; },
  grassy: (x, z) => { const b = biomeAt(x, z); return b === Biome.Grass || b === Biome.Forest; },
});
const dust = new HoverDust((x, z) => biomeAt(x, z) === Biome.Dirt); scene.add(dust.mesh); // [H4]
const smoke = new Smoke(stage.houseMeshes); scene.add(smoke.particles.mesh); // [E7]
const dayNight = new DayNight(env); // [L3]
const vision = new VisionTrail(stage.byName('House_Pivot')); // [S2]
// [A0~A2] 소리: 타격·파괴·물결 효과음과 풀·새 환경음. ?mute=1이면 꺼진 채로 시작한다
const audio = new AudioOutput();
const sound = new WorldAudio(audio), ambience = new Ambience(audio);
await Promise.all([sound.load(), ambience.load()]);
impact.onHit = (target, t) => sound.play(target.wood, target.broken, t);
hover.onWaterRipple = (t) => sound.playWaterRipple(t);
const pipeline = new Pipeline(renderer, scene, camera, env);
const casters = [];
scene.traverse((o) => { if (o.isMesh && o.layers.isEnabled(LAYER_CASTER)) casters.push(o); });
pipeline.setCasters(casters);

// ── 옵션 ──
const opt = { pixel: true, night: false, vision: false, visionBlur: true, wind: true, leaves: true, leafRotation: true, grass: true, snow: true, hover: true, bloom: true, shadows: true, smoke: true, marks: true, sound: new URLSearchParams(location.search).get('mute') !== '1' };
function applyOptions() {
  dayNight.nightTarget = opt.night ? 1 : 0;
  audio.enabled = opt.sound;
  vision.enabled = opt.vision;
  pipeline.options.visionBlur = opt.vision && opt.visionBlur; // VisionBlur는 시야 테스트 중에만 쓴다
  pipeline.options.bloom = opt.bloom; pipeline.options.shadows = opt.shadows;
  for (const l of leafSets) { for (const m of l.meshes) m.visible = opt.leaves; l.material.uniforms.uLeafRotationVariation.value = opt.leafRotation ? 1 : 0; }
  grass.mesh.visible = opt.grass;
  for (const o of grass.suppressed) o.visible = !opt.grass;
  for (const t of targets) { t.enableSnow = opt.snow; for (const c of t.caps) c.refresh(); t.apply(t.uniforms.uFlash.value); }
  for (const t of targets) t.marksEnabled = opt.marks;
  if (!opt.marks) for (const t of targets) { t.damage.clear(); t.apply(t.uniforms.uFlash.value); }
  resize();
  document.querySelectorAll('[data-k]').forEach((el) => { el.checked = !!opt[el.dataset.k]; });
}
document.querySelectorAll('[data-k]').forEach((el) => el.addEventListener('change', () => { opt[el.dataset.k] = el.checked; applyOptions(); }));
// Day01StageEffects.SelectShoreline: 해안을 바꾸면 호버 메시를 새 해안 메시로 다시 만들고 자국을 지운다
$('shore').addEventListener('change', (e) => { shore.select(+e.target.value); enableHoverTerrain(stage.tiles); hover.reset(); });
$('removal').addEventListener('change', (e) => { for (const t of targets) t.removalMode = e.target.value; });
$('reset').addEventListener('click', resetAll);
$('zoom-reset').addEventListener('click', () => { zoom = 1; focus.set(0, env.camera.focusY, 0); });
function resetAll() { for (const t of targets) t.reset(); impact.reset(); hover.reset(); dust.reset(); vision.reset(); sound.reset(); }

// ── 크기 ──
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
  canvas.style.width = '100%'; canvas.style.height = '100%';
  pipeline.resize(w, h, opt.pixel);
}
window.addEventListener('resize', resize);

function updateCamera() {
  const size = BASE_SIZE / zoom, aspect = 16 / 9;
  camera.left = -size * aspect; camera.right = size * aspect; camera.top = size; camera.bottom = -size;
  camera.updateProjectionMatrix();
  camera.position.copy(focus).add(OFFSET);
  camera.lookAt(focus);
  camera.updateMatrixWorld();
  if (impact.shake > 0) {
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    camera.position.addScaledVector(right, Math.sin(impact.shake * 160) * impact.shake * 0.2);
    camera.updateMatrixWorld();
  }
}

// ── 입력 ──
const pointer = { inside: false, x: 0, y: 0 };
const raycaster = new THREE.Raycaster(); raycaster.layers.enableAll();
function ndcFromEvent(e) {
  const dpr = canvas.width / canvas.clientWidth;
  const v = pipeline.viewport;
  let u = (e.clientX * dpr - v.x) / v.w, w = 1 - (e.clientY * dpr - (canvas.height - v.y - v.h)) / v.h;
  if (u < 0 || u > 1 || w < 0 || w > 1) return null;
  if (opt.pixel) { u = (Math.floor(u * pipeline.size.w) + 0.5) / pipeline.size.w; w = (Math.floor(w * pipeline.size.h) + 0.5) / pipeline.size.h; }
  return new THREE.Vector2(u * 2 - 1, w * 2 - 1);
}
const visibleDeep = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
function pick(ndc) {
  raycaster.setFromCamera(ndc, camera);
  const list = stage.pickables.filter(visibleDeep);
  const hits = raycaster.intersectObjects(list, false);
  return hits[0] || null;
}
function planePoint(ndc) {
  raycaster.setFromCamera(ndc, camera);
  const p = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p)) return null;
  const ux = -p.x, uz = p.z;
  return ux >= -6 && ux < 6 && uz >= -5 && uz < 5 ? p : null;
}
// [X6] 맞은 자리 색(선형)
const sampleHitColor = createHitColorSampler(readPixels(ctx.blendTex));
function hitInfo(hit) {
  const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  const color = sampleHitColor(hit);
  return { object: hit.object, point: hit.point.clone(), normal: n, color, linear: color };
}
let current = null; // 현재 커서 아래
let fakeCursor = null, lastPlane = null;
// [H5] 지면 커서: 지형 타일 윗면만 지면으로 보고, 움직임·풀 스침을 판정한다
const groundCursor = new GroundCursor({
  isGround: (o) => !!o.userData.isTile && !o.userData.target,
  hasGrassAt: (p) => opt.grass && grass.hasGrassAt(p),
  sampleColor: sampleHitColor,
});
canvas.addEventListener('pointermove', (e) => {
  if (e.clientX !== pointer.x || e.clientY !== pointer.y) groundCursor.markMoved();
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; pointer.event = e;
  if (drag) { panBy(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; }
});
canvas.addEventListener('pointerleave', () => { pointer.inside = false; });
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button === 1 || e.button === 2) { drag = { x: e.clientX, y: e.clientY }; e.preventDefault(); return; }
  const ndc = ndcFromEvent(e); if (!ndc) return;
  const hit = pick(ndc); if (!hit) return;
  const info = hitInfo(hit);
  const target = hit.object.userData.target ? targets.find((t) => t.index === hit.object.userData.target.index) : null;
  if (target) { if (target.canHit && !impact.isSwinging) impact.begin(target, { object: info.object, point: info.point, normal: info.normal, color: info.linear }); }
  else impact.tap(info.point, info.normal, info.linear);
});
window.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
function panBy(dx, dy) {
  const s = (BASE_SIZE / zoom) * 2 / (canvas.clientHeight * pipeline.viewport.h / canvas.height);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0); right.y = 0; right.normalize();
  const fwd = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).negate(); fwd.y = 0; fwd.normalize();
  focus.addScaledVector(right, -dx * s).addScaledVector(fwd, dy * s * 1.4);
}
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const ndc = ndcFromEvent(e);
  const before = ndc ? planePoint(ndc) || (() => { raycaster.setFromCamera(ndc, camera); return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()); })() : null;
  zoom = THREE.MathUtils.clamp(zoom * Math.exp(-e.deltaY * 0.0015), 0.5, 6);
  updateCamera();
  if (before && ndc) {
    raycaster.setFromCamera(ndc, camera);
    const after = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (after) focus.add(before.sub(after).setY(0));
  }
}, { passive: false });
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const toggle = { p: 'pixel', n: 'night', v: 'vision', b: 'visionBlur', g: 'leafRotation', m: 'sound' }[k];
  if (toggle) { opt[toggle] = !opt[toggle]; applyOptions(); }
  if (k === 'h') $('panel').classList.toggle('hide');
  if (k === 'r') resetAll();
  if (k === '+' || k === '=') zoom = Math.min(6, zoom * 1.25);
  if (k === '-') zoom = Math.max(0.5, zoom / 1.25);
  if (k === '0') { zoom = 1; focus.set(0, env.camera.focusY, 0); }
  const step = 40;
  if (e.key === 'ArrowLeft') panBy(step, 0); if (e.key === 'ArrowRight') panBy(-step, 0);
  if (e.key === 'ArrowUp') panBy(0, step); if (e.key === 'ArrowDown') panBy(0, -step);
});

// ── 루프 ──
const clock = new THREE.Clock();
let time = 0, frames = 0, fpsTime = 0, cpu = 0;
const camRight = new THREE.Vector3(), camUp = new THREE.Vector3(), camFwd = new THREE.Vector3();
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;
  const t0 = performance.now();
  updateCamera();
  // 셰이더 전역
  G.uTime.value = time;
  G.uWind.value.set(WIND_DIR[0], WIND_DIR[1], time, opt.wind ? 1 : 0);
  camRight.setFromMatrixColumn(camera.matrixWorld, 0); camUp.setFromMatrixColumn(camera.matrixWorld, 1); camFwd.setFromMatrixColumn(camera.matrixWorld, 2).negate();
  G.uCamRightU.value.set(-camRight.x, camRight.y, camRight.z);
  G.uCamUpU.value.set(-camUp.x, camUp.y, camUp.z);
  G.uCamForwardU.value.set(-camFwd.x, camFwd.y, camFwd.z);
  G.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  G.uInvViewProj.value.copy(G.uViewProj.value).invert();
  // 커서
  let hit = null, plane = null;
  if (fakeCursor) {
    const ndc = fakeCursor.clone().project(camera);
    hit = pick(new THREE.Vector2(ndc.x, ndc.y)); plane = fakeCursor.clone();
  } else if (pointer.inside && pointer.event && !drag) {
    const ndc = ndcFromEvent(pointer.event);
    if (ndc) { hit = pick(ndc); plane = planePoint(ndc); }
  }
  lastPlane = plane;
  const hoveredTarget = hit?.object.userData.target ? targets.find((t) => t.index === hit.object.userData.target.index) : null;
  for (const t of targets) t.hover = t === hoveredTarget && t.canHit;
  current = hit;
  const groundHit = groundCursor.update(hit, !!fakeCursor); // [H5]
  hover.update(groundHit, time, dt, opt.hover); // [H0]
  dust.update(groundHit, time, dt, opt.hover, groundColorFn(groundCursor)); // [H4]
  dayNight.update(dt);
  ambience.tick(dt, true, dayNight.nightTarget < 0.5, groundCursor.brushingGrass); // [A2]
  vision.update(plane, dt);
  pipeline.clearColor = dayNight.background;
  // 대상·충격·연기
  impact.animate(dt);
  impact.tick(dt);
  for (const t of targets) t.tick(dt);
  smoke.update(dt, time, opt.wind ? 1 : 0, opt.smoke);
  // 렌더
  pipeline.updateShadowCamera(new THREE.Vector3(0, 0, 0));
  pipeline.render(opt.visionBlur && vision.cursorFade > 0.01 && plane ? { center: plane, radius: VISION_RADIUS } : null);
  cpu += performance.now() - t0;
  frames++; fpsTime += dt;
  if (fpsTime >= 0.5) {
    $('st-fps').textContent = (frames / fpsTime).toFixed(0);
    $('st-ms').textContent = (cpu / frames).toFixed(2);
    $('st-draw').textContent = pipeline.stats.calls;
    $('st-tri').textContent = pipeline.stats.triangles.toLocaleString();
    $('st-res').textContent = `${pipeline.size.w}×${pipeline.size.h}`;
    frames = 0; fpsTime = 0; cpu = 0;
  }
  requestAnimationFrame(frame);
}
$('st-grass').textContent = grass.count.toLocaleString();
$('st-leaf').textContent = leafCount.toLocaleString();
$('st-targets').textContent = `${targets.filter((t) => t.wood).length} / ${targets.filter((t) => !t.wood).length}`;
applyOptions();
status.textContent = '';
requestAnimationFrame(frame);

// 확인용 핸들
window.__showcase = {
  THREE, scene, stage, targets, pipeline, camera, G, opt, applyOptions, shore, grass, leafSets, impact, hover, dust, dayNight, vision, focus, audio, sound, ambience, groundCursor,
  setZoom: (z) => { zoom = z; },
  // 원본 영상과 같은 1920×1080(내부 640×360) 조건으로 한 장 찍어 dataURL로 돌려준다
  capture(width = 1920, height = 1080) {
    renderer.setSize(width, height, false);
    pipeline.resize(width, height, opt.pixel);
    updateCamera();
    pipeline.render(opt.visionBlur && vision.cursorFade > 0.01 && lastPlane ? { center: lastPlane, radius: VISION_RADIUS } : null);
    const url = canvas.toDataURL('image/png');
    resize();
    return url;
  },
  // 커서를 Unity 스테이지 좌표(x,z)에 둔 것처럼 흉내 낸다(시야·호버 확인용)
  setCursor(x, z) { fakeCursor = x === null ? null : new THREE.Vector3(-x, 0, z); },
  // Unity 스테이지 좌표(x,z)의 대상을 친다
  hitTarget(name) {
    const t = targets.find((x) => x.name === name); if (!t) return false;
    const m = t.meshes.find((x) => x.visible); const p = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
    impact.begin(t, { object: m, point: p, normal: camera.position.clone().sub(p).setY(0).normalize(), color: [0.4, 0.3, 0.2] });
    return true;
  },
};
