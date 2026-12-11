// 편집 화면 — 3D 뷰(리깅 표시·관절 선택·회전 기즈모) + 뼈대 트리 + 속성 + 타임라인
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { h, toast } from './ui.js';
import { getModel, getClips, putClips } from './storage.js';
import { BUILTIN_ID, loadModelRoot, measure } from './loader.js';
import { mapHumanoid, missingRequired, HUMAN_ROLES, REQUIRED_ROLES, ROLE_LABELS } from './humanoid.js';
import { makeRig, applyClip, newClip, cloneClip, setKey, removeKey, hasKey, allKeyFrames, reduceKeys, clampClip } from './clip.js';
import { Timeline } from './timeline.js';
import { openAddAnimation, openExport } from './dialogs.js';

const BUILTIN = { id: BUILTIN_ID, name: '기본 마네킹', fileName: '내장 모델' };
const isEnd = b => /(_end|end$|nub|endsite|_tip$)/i.test(b.name) && !b.children.some(c => c.isBone);

export class Editor {
  constructor(app, modelId, onBack) {
    this.app = app;
    this.modelId = modelId;
    this.onBack = onBack;
    this.frame = 0;
    this.playing = false;
    this.selected = null;
    this.undoStack = [];
    this.redoStack = [];
    this.disposers = [];
  }

  // ── 초기화 ─────────────────────────────────────────
  async init() {
    this.app.innerHTML = '<div class="library"><div class="lib-head"><h1>불러오는 중…</h1></div></div>';
    const record = this.modelId === BUILTIN_ID ? BUILTIN : await getModel(this.modelId);
    if (!record) { toast('모델을 찾을 수 없습니다.', { error: true }); this.onBack(); return; }
    this.record = record;
    const { root } = await loadModelRoot(record);
    this.model = root;
    this.rig = makeRig(root);
    this.map = mapHumanoid(this.rig.bones);
    this.roleOf = new Map(Object.entries(this.map).map(([r, b]) => [b.name, r]));
    this.clips = await getClips(record.id);
    if (!this.clips.length) this.clips.push(newClip('클립 1', 30, 60));
    this.clip = this.clips[0];

    this.app.innerHTML = '';
    this.buildDom();
    this.buildScene();
    this.timeline = new Timeline(this.tlWrap, this);
    this.bindKeys();
    this.refreshAll();
    this.selectBone(this.map.Hips?.name || this.rig.bones[0]?.name);
    this.loop();
    if (import.meta.env.DEV) window.__animStudio = this; // 개발 중 콘솔 점검용
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.flushSave();
    this.disposers.forEach(d => d());
    this.timeline?.dispose();
    this.tc?.dispose();
    this.orbit?.dispose();
    this.renderer?.dispose();
  }

  // ── DOM ───────────────────────────────────────────
  buildDom() {
    const r = this.record;
    this.clipSelect = h('select', { title: '편집할 클립', onchange: () => this.useClip(this.clips.find(c => c.id === this.clipSelect.value)) });

    const top = h('div', { class: 'topbar' },
      h('button', { class: 'btn ghost', onclick: () => this.onBack(), title: '모델 목록으로' }, '← 모델 목록'),
      h('div', { class: 'sep' }),
      h('div', { class: 'title', title: r.name }, r.name),
      h('div', { class: 'sep' }),
      h('span', { class: 'muted' }, '클립'),
      this.clipSelect,
      h('button', { class: 'btn', onclick: () => this.addClip(newClip(`클립 ${this.clips.length + 1}`, this.clip?.fps || 30, 60)), title: '빈 클립 추가' }, '＋ 빈 클립'),
      h('button', { class: 'btn', onclick: () => this.clip && this.addClip(cloneClip(this.clip)), title: '현재 클립 복제' }, '복제'),
      h('button', { class: 'btn danger', onclick: () => this.deleteClip(), title: '현재 클립 삭제' }, '삭제'),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => openAddAnimation(this) }, '✨ AI·파일로 애니메이션 추가'),
      h('button', { class: 'btn primary', onclick: () => openExport(this) }, '⬇ Unity로 내보내기'),
    );

    // 왼쪽: 뼈대 트리 / 휴머노이드 매핑
    this.treeEl = h('div', { class: 'tree' });
    this.mapEl = h('div', { class: 'map-list hidden' });
    this.searchInput = h('input', { type: 'text', placeholder: '뼈 이름 검색', oninput: () => this.refreshTree() });
    const searchBox = h('div', { class: 'search' }, this.searchInput);
    const tabTree = h('button', { class: 'on', onclick: () => setTab(0) }, '뼈대');
    const tabMap = h('button', { onclick: () => setTab(1) }, 'Humanoid 매핑');
    const setTab = i => {
      tabTree.classList.toggle('on', i === 0); tabMap.classList.toggle('on', i === 1);
      this.treeEl.classList.toggle('hidden', i !== 0); searchBox.classList.toggle('hidden', i !== 0);
      this.mapEl.classList.toggle('hidden', i !== 1);
    };
    const left = h('div', { class: 'panel left' }, h('div', { class: 'tabs' }, tabTree, tabMap), searchBox, this.treeEl, this.mapEl);

    // 가운데: 뷰포트
    this.view = h('div', { class: 'viewport' });
    const tog = (label, key, init, fn, title) => {
      const b = h('button', { class: `btn sm ${init ? 'on' : ''}`, title, onclick: () => { const v = !b.classList.contains('on'); b.classList.toggle('on', v); fn(v); } }, label);
      this[key] = b;
      return b;
    };
    this.view.append(
      h('div', { class: 'vp-tools' },
        tog('메시', 'tMesh', true, v => this.setMeshVisible(v), '모델 표면 보이기'),
        tog('반투명', 'tXray', false, v => this.setXray(v), '모델을 반투명하게 해서 뼈를 보기'),
        tog('뼈대', 'tBones', true, v => { this.skelHelper.visible = v; this.markers.visible = v; }, '리깅(뼈·관절) 보이기'),
        tog('바닥', 'tGrid', true, v => { this.grid.visible = v; }, '바닥 격자'),
      ),
      h('div', { class: 'vp-tools r' },
        h('button', { class: 'btn sm', onclick: () => this.frameCamera('front'), title: '정면에서 보기' }, '정면'),
        h('button', { class: 'btn sm', onclick: () => this.frameCamera('side'), title: '옆에서 보기' }, '측면'),
        h('button', { class: 'btn sm', onclick: () => this.frameCamera(), title: '모델에 맞추기 (F)' }, '맞춤'),
      ),
      h('div', { class: 'vp-hint', html: '<b>관절 클릭</b> 선택 · <b>링 드래그</b> 회전(자동 키) · <b>왼쪽 드래그</b> 시점 · <b>오른쪽 드래그</b> 이동 · <b>휠</b> 확대' }),
    );

    // 오른쪽: 속성
    this.inspector = h('div', { class: 'panel right' });

    // 아래: 타임라인
    this.playBtn = h('button', { class: 'btn', onclick: () => this.togglePlay(), title: '재생/정지 (Space)' }, '▶ 재생');
    this.frameInput = h('input', {
      type: 'number', class: 'frame', min: 0, step: 1,
      oninput: () => { if (this.frameInput.value !== '') this.setFrame(+this.frameInput.value); },
      onkeydown: e => { if (e.key === 'Enter' || e.key === 'Escape') this.frameInput.blur(); },
    });
    this.timeLabel = h('span', { class: 'time' });
    this.loopBtn = h('button', { class: 'btn sm', title: '반복 재생', onclick: () => { if (!this.clip) return; this.clip.loop = !this.clip.loop; this.changed(); } }, '반복');
    this.tlWrap = h('div', { class: 'tl-canvas-wrap' });
    const timeline = h('div', { class: 'timeline' },
      h('div', { class: 'transport' },
        h('button', { class: 'btn sm', onclick: () => this.setFrame(0), title: '처음 (Home)' }, '⏮'),
        h('button', { class: 'btn sm', onclick: () => this.jumpKey(-1), title: '이전 키 (Shift+←)' }, '◆◀'),
        this.playBtn,
        h('button', { class: 'btn sm', onclick: () => this.jumpKey(1), title: '다음 키 (Shift+→)' }, '▶◆'),
        h('button', { class: 'btn sm', onclick: () => this.setFrame(this.clip?.frames || 0), title: '끝 (End)' }, '⏭'),
        h('span', { class: 'muted', style: { marginLeft: '8px' } }, '프레임'),
        this.frameInput,
        this.timeLabel,
        this.loopBtn,
        h('div', { class: 'grow' }),
        h('button', { class: 'btn sm', onclick: () => this.keySelected(), title: '선택한 뼈의 현재 자세를 키로 저장 (K)' }, '◆ 선택 뼈 키 (K)'),
        h('button', { class: 'btn sm', onclick: () => this.keyAll(), title: '모든 뼈의 현재 자세를 키로 저장 (Shift+K)' }, '◆ 전체 자세 키 (Shift+K)'),
        h('button', { class: 'btn sm danger', onclick: () => this.deleteKey(), title: '선택한 키 삭제 (Delete)' }, '키 삭제 (Del)'),
        h('button', { class: 'btn sm', onclick: () => this.undo(), title: '되돌리기 (Ctrl+Z)' }, '↶'),
        h('button', { class: 'btn sm', onclick: () => this.redo(), title: '다시 실행 (Ctrl+Shift+Z)' }, '↷'),
      ),
      this.tlWrap,
    );

    this.app.append(h('div', { class: 'editor' }, top, left, this.view, this.inspector, timeline));
  }

  // ── 3D 장면 ───────────────────────────────────────
  buildScene() {
    const renderer = this.renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.view.prepend(renderer.domElement);
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color('#101216');
    scene.add(new THREE.HemisphereLight(0xffffff, 0x2a3140, 2.0));
    const dl = new THREE.DirectionalLight(0xffffff, 2.0);
    dl.position.set(3, 6, 4);
    scene.add(dl);

    const { unit, height } = measure(this.model);
    this.unit = unit;
    this.height = height;
    this.display = new THREE.Group();
    this.display.scale.setScalar(unit);
    this.display.add(this.model);
    scene.add(this.display);

    this.grid = new THREE.GridHelper(Math.max(4, height * 4), 20, 0x3a4150, 0x262b35);
    scene.add(this.grid);

    this.camera = new THREE.PerspectiveCamera(35, 1, height * 0.01, height * 200);
    this.orbit = new OrbitControls(this.camera, renderer.domElement);
    this.orbit.enableDamping = true;

    // 리깅 표시
    this.skelHelper = new THREE.SkeletonHelper(this.model);
    this.skelHelper.material.depthTest = false;
    this.skelHelper.material.transparent = true;
    this.skelHelper.material.opacity = 0.85;
    this.skelHelper.renderOrder = 10;
    scene.add(this.skelHelper);
    this.markers = new THREE.Group();
    const r = height * 0.011;
    const geo = new THREE.SphereGeometry(1, 12, 8);
    this.markerOf = new Map();
    for (const b of this.rig.bones) {
      if (isEnd(b)) continue;
      const side = /left|(^|[^a-z])l([^a-z]|$)/i.test(b.name) ? 'l' : /right|(^|[^a-z])r([^a-z]|$)/i.test(b.name) ? 'r' : 'c';
      const base = side === 'l' ? 0x7fa7e6 : side === 'r' ? 0xe6a77f : 0xe8eaf0;
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: base, depthTest: false, transparent: true, opacity: 0.9 }));
      m.scale.setScalar(this.roleOf.has(b.name) ? r : r * 0.6);
      m.renderOrder = 11;
      m.userData = { bone: b, base, size: m.scale.x };
      this.markers.add(m);
      this.markerOf.set(b.name, m);
    }
    scene.add(this.markers);

    // 회전 기즈모
    this.tc = new TransformControls(this.camera, renderer.domElement);
    this.tc.setSpace('local');
    this.tc.setMode('rotate');
    this.tc.setSize(0.85);
    scene.add(this.tc.getHelper());
    this.tc.addEventListener('dragging-changed', e => {
      this.orbit.enabled = !e.value;
      if (e.value) { this.pause(); this.pushUndo(); this.dragging = true; } else { this.dragging = false; this.changed(); }
    });
    this.tc.addEventListener('objectChange', () => {
      const b = this.selected;
      if (!b || !this.clip) return;
      const f = Math.round(this.frame);
      setKey(this.clip, b.name, 'rot', f, b.quaternion.toArray());
      if (this.tc.mode === 'translate') setKey(this.clip, b.name, 'pos', f, b.position.toArray());
      this.refreshInspectorValues();
      this.timeline.draw();
    });

    // 관절 클릭 선택
    const ray = new THREE.Raycaster();
    let down = null;
    const el = renderer.domElement;
    const onDown = e => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = e => {
      if (!down || this.dragging || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const rect = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), this.camera);
      if (!this.markers.visible) return;
      const hit = ray.intersectObjects(this.markers.children, false)[0];
      if (hit) this.selectBone(hit.object.userData.bone.name);
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.view);
    this.disposers.push(() => ro.disconnect());
    this.resize();
    this.frameCamera('front');
  }

  resize() {
    const r = this.view.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
  }

  frameCamera(view) {
    applyClip(this.rig, null, 0);
    this.model.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const b of this.rig.bones) box.expandByPoint(b.getWorldPosition(new THREE.Vector3()));
    const c = box.getCenter(new THREE.Vector3());
    const hgt = Math.max(this.height, 0.5);
    const dist = hgt / (2 * Math.tan(THREE.MathUtils.degToRad(17.5))) * 1.35;
    const dir = view === 'side' ? new THREE.Vector3(1, 0.08, 0) : view === 'front' ? new THREE.Vector3(0, 0.08, 1) : this.camera.position.clone().sub(this.orbit.target).normalize();
    if (!isFinite(dir.x) || dir.lengthSq() === 0) dir.set(0.35, 0.1, 1);
    this.orbit.target.copy(c);
    this.camera.position.copy(c).add(dir.normalize().multiplyScalar(dist));
    this.orbit.update();
    this.applyPose();
  }

  setMeshVisible(v) {
    this.model.traverse(o => { if (o.isMesh) o.visible = v; });
  }

  setXray(v) {
    this.model.traverse(o => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        m.userData.orig ??= { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite };
        const orig = m.userData.orig;
        m.transparent = v ? true : orig.transparent;
        m.opacity = v ? 0.3 : orig.opacity;
        m.depthWrite = v ? false : orig.depthWrite;
        m.needsUpdate = true;
      }
    });
  }

  /** 내보내기 전에 표시용 상태(반투명)를 원래대로 */
  withCleanMaterials(fn) {
    const x = this.tXray.classList.contains('on');
    if (x) this.setXray(false);
    try { return fn(); } finally { if (x) this.setXray(true); }
  }

  loop() {
    let last = performance.now();
    let inspT = 0;
    const tick = now => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (this.playing && this.clip) {
        let f = this.frame + dt * this.clip.fps;
        if (f > this.clip.frames) {
          if (this.clip.loop) f = f % Math.max(1, this.clip.frames);
          else { f = this.clip.frames; this.pause(); }
        }
        this.frame = f;
        this.applyPose();
        this.refreshTransport();
        this.timeline.draw();
        if ((inspT += dt) > 0.15) { inspT = 0; this.refreshInspectorValues(); }
      }
      this.orbit.update();
      this.updateMarkers();
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(tick);
  }

  updateMarkers() {
    const v = new THREE.Vector3();
    for (const m of this.markers.children) m.position.copy(m.userData.bone.getWorldPosition(v));
  }

  applyPose() {
    if (this.dragging) return;
    applyClip(this.rig, this.clip, this.frame);
    this.model.updateMatrixWorld(true);
  }

  // ── 상태 변경 ─────────────────────────────────────
  setFrame(f) {
    if (!this.clip) return;
    this.frame = Math.round(Math.min(this.clip.frames, Math.max(0, f || 0)));
    this.applyPose();
    this.refreshTransport();
    this.refreshInspectorValues();
    this.timeline.draw();
  }

  togglePlay() { this.playing ? this.pause() : this.play(); }
  play() {
    if (!this.clip) return;
    if (this.frame >= this.clip.frames) this.frame = 0;
    this.playing = true;
    this.playBtn.textContent = '⏸ 정지';
  }
  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.playBtn.textContent = '▶ 재생';
    this.setFrame(Math.round(this.frame));
  }

  jumpKey(dir) {
    if (!this.clip) return;
    const frames = this.selected && this.clip.tracks[this.selected.name]
      ? [...new Set(Object.values(this.clip.tracks[this.selected.name]).flat().map(k => k.f))].sort((a, b) => a - b)
      : allKeyFrames(this.clip);
    const f = Math.round(this.frame);
    const next = dir > 0 ? frames.find(x => x > f) : [...frames].reverse().find(x => x < f);
    if (next !== undefined) this.setFrame(next);
  }

  selectBone(name, { keepKey = false } = {}) {
    const b = this.rig.byName[name];
    if (!b) return;
    this.selected = b;
    if (!keepKey && this.timeline) this.timeline.sel = null;
    const isRoot = b === this.map.Hips || !b.parent?.isBone;
    if (!isRoot && this.tc.mode === 'translate') this.tc.setMode('rotate');
    this.tc.attach(b);
    for (const m of this.markers.children) {
      const sel = m.userData.bone === b;
      m.material.color.set(sel ? 0xffd166 : m.userData.base);
      m.scale.setScalar(sel ? m.userData.size * 1.5 : m.userData.size);
    }
    this.refreshTree(true);
    this.refreshInspector();
    this.timeline?.draw();
  }

  useClip(clip) {
    this.pause();
    this.clip = clip || null;
    this.undoStack = []; this.redoStack = [];
    this.frame = 0;
    if (this.timeline) this.timeline.sel = null;
    this.refreshAll();
    this.setFrame(0);
  }

  addClip(clip, { select = true } = {}) {
    this.clips.push(clip);
    if (select) this.useClip(clip);
    this.save();
    toast(`'${clip.name}' 클립을 추가했습니다`);
  }

  deleteClip() {
    if (!this.clip) return;
    if (!confirm(`'${this.clip.name}' 클립을 삭제할까요?`)) return;
    this.clips.splice(this.clips.indexOf(this.clip), 1);
    this.useClip(this.clips[0] || null);
    this.save();
  }

  keySelected() {
    const b = this.selected;
    if (!b || !this.clip) return;
    this.pushUndo();
    const f = Math.round(this.frame);
    setKey(this.clip, b.name, 'rot', f, b.quaternion.toArray());
    if (b === this.map.Hips || !b.parent?.isBone) setKey(this.clip, b.name, 'pos', f, b.position.toArray());
    this.changed();
  }

  keyAll() {
    if (!this.clip) return;
    this.pushUndo();
    const f = Math.round(this.frame);
    for (const b of this.rig.bones) {
      if (isEnd(b)) continue;
      setKey(this.clip, b.name, 'rot', f, b.quaternion.toArray());
    }
    const root = this.map.Hips || this.rig.bones[0];
    if (root) setKey(this.clip, root.name, 'pos', f, root.position.toArray());
    this.changed();
    toast(`프레임 ${f}에 전체 자세 키를 저장했습니다`);
  }

  deleteKey() {
    if (this.timeline.deleteSelected()) return;
    const b = this.selected;
    const f = Math.round(this.frame);
    if (!b || !this.clip || !(hasKey(this.clip, b.name, 'rot', f) || hasKey(this.clip, b.name, 'pos', f))) {
      toast('지울 키가 없습니다. 타임라인에서 키(◆)를 클릭해 고르세요.');
      return;
    }
    this.pushUndo();
    removeKey(this.clip, b.name, 'rot', f);
    removeKey(this.clip, b.name, 'pos', f);
    this.changed();
  }

  // ── 되돌리기·저장 ─────────────────────────────────
  pushUndo() {
    if (!this.clip) return;
    this.undoStack.push(JSON.stringify(this.clip));
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack = [];
  }

  restore(json) {
    const data = JSON.parse(json);
    Object.keys(this.clip).forEach(k => delete this.clip[k]);
    Object.assign(this.clip, data);
    this.changed();
  }

  undo() {
    if (!this.undoStack.length) return toast('되돌릴 작업이 없습니다');
    this.redoStack.push(JSON.stringify(this.clip));
    this.restore(this.undoStack.pop());
  }

  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(JSON.stringify(this.clip));
    this.restore(this.redoStack.pop());
  }

  changed() {
    this.applyPose();
    this.refreshClipSelect();
    this.refreshTransport();
    this.refreshInspector();
    this.refreshTree();
    this.timeline.draw();
    this.save();
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushSave(), 500);
  }

  flushSave() {
    clearTimeout(this.saveTimer);
    if (!this.record) return;
    putClips(this.record.id, this.clips).catch(e => toast(`저장 실패: ${e.message}`, { error: true }));
  }

  // ── 화면 갱신 ─────────────────────────────────────
  refreshAll() {
    this.refreshClipSelect();
    this.refreshTree();
    this.refreshMap();
    this.refreshInspector();
    this.refreshTransport();
    this.timeline?.draw();
  }

  boneLabel(name) {
    const role = this.roleOf.get(name);
    return role ? `${ROLE_LABELS[role]} · ${name}` : name;
  }

  refreshClipSelect() {
    const sel = this.clipSelect;
    sel.innerHTML = '';
    if (!this.clips.length) sel.append(h('option', { value: '' }, '(클립 없음)'));
    for (const c of this.clips) sel.append(h('option', { value: c.id, selected: c === this.clip }, `${c.name}  ·  ${(c.frames / c.fps).toFixed(2)}초`));
  }

  refreshTransport() {
    const c = this.clip;
    const f = Math.round(this.frame);
    if (document.activeElement !== this.frameInput) this.frameInput.value = f;
    this.frameInput.max = c?.frames ?? 0;
    this.timeLabel.textContent = c ? `/ ${c.frames}  ·  ${(this.frame / c.fps).toFixed(2)}s / ${(c.frames / c.fps).toFixed(2)}s` : '';
    this.loopBtn.classList.toggle('on', !!c?.loop);
  }

  refreshTree(scrollToSel = false) {
    const q = this.searchInput.value.trim().toLowerCase();
    this.collapsed ??= new Set();
    const el = this.treeEl;
    el.innerHTML = '';
    const keyed = new Set(Object.keys(this.clip?.tracks || {}));
    const roots = this.rig.bones.filter(b => !b.parent?.isBone);
    let selRow = null;
    const walk = (b, depth) => {
      const kids = b.children.filter(c => c.isBone);
      const role = this.roleOf.get(b.name);
      const match = !q || b.name.toLowerCase().includes(q) || (role && ROLE_LABELS[role].includes(q));
      if (match) {
        const side = /left|(^|[^a-z])l([^a-z]|$)/i.test(b.name) ? 'side-l' : /right|(^|[^a-z])r([^a-z]|$)/i.test(b.name) ? 'side-r' : '';
        const row = h('div', { class: `row ${side} ${b === this.selected ? 'sel' : ''}`, style: { paddingLeft: `${(q ? 0 : depth) * 12 + 6}px` }, title: b.name, onclick: () => this.selectBone(b.name) },
          h('span', {
            class: 'tog', onclick: e => {
              e.stopPropagation();
              if (!kids.length) return;
              this.collapsed.has(b.name) ? this.collapsed.delete(b.name) : this.collapsed.add(b.name);
              this.refreshTree();
            },
          }, kids.length && !q ? (this.collapsed.has(b.name) ? '▸' : '▾') : ''),
          h('span', { class: 'nm' }, b.name),
          role && h('span', { class: 'role' }, ROLE_LABELS[role]),
          keyed.has(b.name) && h('span', { class: 'dot', title: '이 클립에 키가 있음' }),
        );
        if (b === this.selected) selRow = row;
        el.append(row);
      }
      if (q || !this.collapsed.has(b.name)) kids.forEach(k => walk(k, depth + 1));
    };
    roots.forEach(r => walk(r, 0));
    if (scrollToSel && selRow) selRow.scrollIntoView({ block: 'nearest' });
  }

  refreshMap() {
    const missing = missingRequired(this.map);
    const n = HUMAN_ROLES.filter(r => this.map[r]).length;
    const el = this.mapEl;
    el.innerHTML = '';
    el.append(h('div', { class: 'map-sum', html: missing.length
      ? `<b style="color:var(--bad)">필수 뼈 ${missing.length}개를 찾지 못했습니다.</b><br><span class="muted">Unity에서 Humanoid로 쓰려면 Avatar 설정에서 직접 지정해야 합니다. AI 리타깃도 해당 부위는 움직이지 않습니다.</span>`
      : `<b style="color:var(--ok)">Unity Humanoid 호환</b> <span class="muted">· ${n}/${HUMAN_ROLES.length}개 역할 연결</span><br><span class="muted">AI 모션·가져온 애니메이션이 이 매핑으로 리타깃됩니다.</span>` }));
    for (const role of HUMAN_ROLES) {
      const b = this.map[role];
      const req = REQUIRED_ROLES.includes(role);
      el.append(h('div', { class: 'map-row', title: b ? `${b.name} 선택` : '', onclick: () => b && this.selectBone(b.name) },
        h('span', { class: `st ${b ? 'ok' : req ? 'bad' : 'opt'}` }, b ? '✓' : req ? '✕' : '–'),
        h('span', {}, ROLE_LABELS[role]),
        h('span', { class: 'bn' }, b ? b.name : req ? '없음(필수)' : '없음(선택)'),
      ));
    }
  }

  refreshInspector() {
    const el = this.inspector;
    el.innerHTML = '';
    const b = this.selected;
    const clip = this.clip;

    // 선택한 뼈
    const secBone = h('div', { class: 'section' }, h('h3', {}, '선택한 뼈'));
    if (b) {
      const role = this.roleOf.get(b.name);
      const isRoot = b === this.map.Hips || !b.parent?.isBone;
      const mk = axis => {
        const input = h('input', { type: 'number', step: 1, 'data-axis': axis });
        input.addEventListener('focus', () => this.pushUndo());
        input.addEventListener('input', () => this.setEulerFromInputs());
        return h('label', { class: axis }, h('b', {}, axis.toUpperCase()), input);
      };
      this.eulerBox = h('div', { class: 'xyz' }, mk('x'), mk('y'), mk('z'));
      secBone.append(
        h('div', { class: 'big' }, b.name),
        h('div', { class: 'muted', style: { marginBottom: '12px' } }, role ? `Humanoid: ${ROLE_LABELS[role]} (${role})` : 'Humanoid 역할 없음'),
        h('div', { class: 'muted', style: { marginBottom: '6px' } }, '회전 (로컬, 도)'),
        this.eulerBox,
        isRoot ? h('div', { class: 'row-btns', style: { marginBottom: '10px' } },
          h('button', { class: `btn sm ${this.tc.mode === 'rotate' ? 'on' : ''}`, onclick: () => { this.tc.setMode('rotate'); this.refreshInspector(); } }, '회전 (E)'),
          h('button', { class: `btn sm ${this.tc.mode === 'translate' ? 'on' : ''}`, onclick: () => { this.tc.setMode('translate'); this.refreshInspector(); } }, '이동 (W)'),
        ) : '',
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn sm', onclick: () => this.keySelected() }, '◆ 키 저장 (K)'),
          h('button', { class: 'btn sm', onclick: () => this.resetSelected(), title: '이 뼈를 원래 자세로 돌리고 키 저장' }, '원래 자세로'),
        ),
        h('div', { class: 'note' }, '뷰에서 링을 돌리면 현재 프레임에 자동으로 키가 저장됩니다.'),
      );
    } else secBone.append(h('div', { class: 'empty' }, '뷰의 관절이나 왼쪽 뼈대 목록에서 뼈를 고르세요.'));
    el.append(secBone);

    // 클립
    const secClip = h('div', { class: 'section' }, h('h3', {}, '클립'));
    if (clip) {
      const name = h('input', { type: 'text', value: clip.name, onchange: () => { clip.name = name.value.trim() || clip.name; this.changed(); } });
      const fps = h('select', { onchange: () => this.changeFps(+fps.value) }, ...[24, 30, 60].concat([24, 30, 60].includes(clip.fps) ? [] : [clip.fps]).map(v => h('option', { value: v, selected: v === clip.fps }, `${v} fps`)));
      const len = h('input', { type: 'number', min: 1, step: 1, value: clip.frames, onchange: () => { this.pushUndo(); clip.frames = Math.max(1, Math.round(+len.value || 1)); clampClip(clip); this.setFrame(Math.min(this.frame, clip.frames)); this.changed(); } });
      const keyCount = Object.values(clip.tracks).reduce((s, t) => s + Object.values(t).reduce((a, k) => a + k.length, 0), 0);
      secClip.append(
        h('div', { class: 'field' }, h('span', {}, '이름'), name),
        h('div', { class: 'field' }, h('span', {}, '속도'), fps),
        h('div', { class: 'field' }, h('span', {}, '길이'), h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, len, h('span', { class: 'muted', style: { whiteSpace: 'nowrap' } }, `프레임 · ${(clip.frames / clip.fps).toFixed(2)}초`))),
        h('div', { class: 'muted', style: { margin: '4px 0 10px' } }, `움직이는 뼈 ${Object.keys(clip.tracks).length}개 · 키 ${keyCount}개`),
        h('div', { class: 'row-btns' },
          h('button', {
            class: 'btn sm', title: 'AI·영상 결과처럼 촘촘한 키를 모양을 유지하며 줄입니다',
            onclick: () => { this.pushUndo(); const n = reduceKeys(clip, 1.0, 0.005 / (this.unit || 1)); this.changed(); toast(`키 ${n}개를 줄였습니다`); },
          }, '키 줄이기'),
          h('button', { class: 'btn sm danger', onclick: () => { this.pushUndo(); clip.tracks = {}; this.changed(); } }, '모든 키 지우기'),
        ),
      );
    } else secClip.append(h('div', { class: 'empty' }, '클립이 없습니다.'));
    el.append(secClip);

    // 단축키
    el.append(h('div', { class: 'section' }, h('h3', {}, '단축키'),
      h('div', { class: 'note', html: [
        ['Space', '재생/정지'], ['← →', '한 프레임'], ['Shift+← →', '이전/다음 키'], ['K', '선택 뼈 키'], ['Shift+K', '전체 자세 키'],
        ['Delete', '키 삭제'], ['Ctrl+Z', '되돌리기'], ['F', '카메라 맞춤'], ['Esc', '선택 해제'],
      ].map(([k, d]) => `<kbd>${k}</kbd> ${d}`).join('<br>') }),
    ));
    this.refreshInspectorValues();
  }

  refreshInspectorValues() {
    if (!this.eulerBox || !this.selected) return;
    const e = new THREE.Euler().setFromQuaternion(this.selected.quaternion, 'XYZ');
    for (const input of this.eulerBox.querySelectorAll('input')) {
      if (document.activeElement === input) continue;
      input.value = THREE.MathUtils.radToDeg(e[input.dataset.axis]).toFixed(1);
    }
  }

  setEulerFromInputs() {
    const b = this.selected;
    if (!b || !this.clip) return;
    const v = {};
    for (const input of this.eulerBox.querySelectorAll('input')) v[input.dataset.axis] = THREE.MathUtils.degToRad(+input.value || 0);
    b.quaternion.setFromEuler(new THREE.Euler(v.x, v.y, v.z, 'XYZ'));
    setKey(this.clip, b.name, 'rot', Math.round(this.frame), b.quaternion.toArray());
    this.timeline.draw();
    this.refreshTree();
    this.save();
  }

  resetSelected() {
    const b = this.selected;
    if (!b || !this.clip) return;
    this.pushUndo();
    const r = this.rig.rest[b.name];
    setKey(this.clip, b.name, 'rot', Math.round(this.frame), r.q.toArray());
    if (this.clip.tracks[b.name]?.pos) setKey(this.clip, b.name, 'pos', Math.round(this.frame), r.p.toArray());
    this.changed();
  }

  changeFps(fps) {
    const clip = this.clip;
    if (!clip || fps === clip.fps) return;
    this.pushUndo();
    const k = fps / clip.fps;
    for (const t of Object.values(clip.tracks)) {
      for (const kind of Object.keys(t)) {
        const seen = new Map();
        for (const key of t[kind]) seen.set(Math.round(key.f * k), { f: Math.round(key.f * k), v: key.v });
        t[kind] = [...seen.values()].sort((a, b) => a.f - b.f);
      }
    }
    clip.frames = Math.max(1, Math.round(clip.frames * k));
    clip.fps = fps;
    this.frame = Math.round(this.frame * k);
    this.changed();
  }

  // ── 키보드 ────────────────────────────────────────
  bindKeys() {
    const onKey = e => {
      if (document.querySelector('.modal-back')) return;
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key;
      const mod = e.ctrlKey || e.metaKey;
      if (k === ' ') { e.preventDefault(); this.togglePlay(); }
      else if (mod && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); }
      else if (mod && k.toLowerCase() === 'y') { e.preventDefault(); this.redo(); }
      else if (k === 'ArrowRight') { e.preventDefault(); e.shiftKey ? this.jumpKey(1) : this.setFrame(Math.round(this.frame) + 1); }
      else if (k === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? this.jumpKey(-1) : this.setFrame(Math.round(this.frame) - 1); }
      else if (k === 'Home') this.setFrame(0);
      else if (k === 'End') this.setFrame(this.clip?.frames || 0);
      else if (k.toLowerCase() === 'k') e.shiftKey ? this.keyAll() : this.keySelected();
      else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); this.deleteKey(); }
      else if (k.toLowerCase() === 'f') this.frameCamera();
      else if (k.toLowerCase() === 'e') { this.tc.setMode('rotate'); this.refreshInspector(); }
      else if (k.toLowerCase() === 'w' && (this.selected === this.map.Hips || !this.selected?.parent?.isBone)) { this.tc.setMode('translate'); this.refreshInspector(); }
      else if (k === 'Escape') { this.selected = null; this.tc.detach(); this.selectNone(); }
    };
    window.addEventListener('keydown', onKey);
    this.disposers.push(() => window.removeEventListener('keydown', onKey));
  }

  selectNone() {
    for (const m of this.markers.children) { m.material.color.set(m.userData.base); m.scale.setScalar(m.userData.size); }
    this.refreshTree();
    this.refreshInspector();
    this.timeline.draw();
  }
}
