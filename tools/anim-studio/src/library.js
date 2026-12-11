// 모델 목록 화면
import * as THREE from 'three';
import { h, toast, pickFile } from './ui.js';
import { listModels, putModel, deleteModel, getClips, putClips } from './storage.js';
import { parseFile, countBones, BUILTIN_ID, MODEL_EXT, extOf, measure, loadModelRoot } from './loader.js';
import { mapHumanoid, missingRequired } from './humanoid.js';
import { makeRig } from './clip.js';
import { copyAnimation } from './retarget.js';
import { uid } from './clip.js';

const BUILTIN = { id: BUILTIN_ID, name: '기본 마네킹', fileName: '내장 모델', builtin: true };

let thumbRenderer;
function renderThumb(root) {
  thumbRenderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  thumbRenderer.setSize(320, 320, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x334055, 2.2));
  const dir = new THREE.DirectionalLight(0xffffff, 1.8);
  dir.position.set(2, 4, 3);
  scene.add(dir);
  const holder = new THREE.Group();
  holder.add(root);
  scene.add(holder);
  const { box } = measure(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 10000);
  const dist = Math.max(size.y, size.x) / (2 * Math.tan(THREE.MathUtils.degToRad(15))) * 1.15;
  cam.position.set(center.x + dist * 0.35, center.y + size.y * 0.08, center.z + dist);
  cam.lookAt(center);
  thumbRenderer.render(scene, cam);
  const url = thumbRenderer.domElement.toDataURL('image/png');
  holder.remove(root);
  return url;
}

async function importModelFile(file) {
  const ext = extOf(file.name);
  if (!MODEL_EXT.includes(ext)) throw new Error(`${file.name}: GLB·GLTF·FBX만 가져올 수 있습니다.`);
  const { root, animations } = await parseFile(file.name, file);
  const bones = countBones(root);
  if (!bones) throw new Error(`${file.name}: 뼈(리깅)가 없는 모델입니다. 리깅된 휴머노이드를 사용하세요.`);
  const rig = makeRig(root);
  const map = mapHumanoid(rig.bones);
  const missing = missingRequired(map);
  const id = uid();
  const record = {
    id,
    name: file.name.replace(/\.[^.]+$/, ''),
    fileName: file.name,
    blob: file,
    bones,
    missing,
    thumb: renderThumb(root),
    created: Date.now(),
  };
  await putModel(record);
  // 파일에 들어 있던 애니메이션은 클립으로 옮겨 둔다
  if (animations.length) {
    const clips = animations.map(a => copyAnimation(root, a, rig, { fps: 30, name: a.name || 'Take' }));
    await putClips(id, clips);
  }
  return record;
}

export async function showLibrary(app, open) {
  const grid = h('div', { class: 'lib-grid' });
  const veil = h('div', { class: 'drop-veil hidden' }, '모델 파일을 놓으면 목록에 추가합니다');

  const doImport = async files => {
    for (const f of files) {
      try {
        toast(`${f.name} 읽는 중…`, { cls: 'lib-toast' });
        const r = await importModelFile(f);
        toast(`${r.name} 추가 완료${r.missing.length ? ` · Humanoid 필수 뼈 ${r.missing.length}개 없음` : ''}`, { cls: 'lib-toast' });
      } catch (e) {
        console.error(e);
        toast(e.message, { error: true, cls: 'lib-toast' });
      }
    }
    await render();
  };

  const page = h('div', { class: 'library' },
    h('div', { class: 'lib-head' },
      h('div', {},
        h('h1', {}, 'Anim Studio'),
        h('div', { class: 'sub' }, '휴머노이드 모델을 고르면 리깅·타임라인 편집 화면이 열립니다'),
      ),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn primary', onclick: async () => doImport(await pickFile('.glb,.gltf,.fbx', true)) }, '＋ 모델 가져오기'),
    ),
    grid,
    veil,
  );
  app.append(page);

  let builtinThumb;
  async function render() {
    const models = (await listModels()).sort((a, b) => b.created - a.created);
    if (!builtinThumb) {
      const { root } = await loadModelRoot(BUILTIN);
      builtinThumb = renderThumb(root);
    }
    const counts = await Promise.all([BUILTIN, ...models].map(m => getClips(m.id).then(c => c.length)));
    grid.innerHTML = '';
    [{ ...BUILTIN, thumb: builtinThumb, bones: 27, missing: [] }, ...models].forEach((m, i) => {
      const ok = !m.missing?.length;
      grid.append(h('div', { class: 'card', onclick: () => open(m.id), title: `${m.name} 편집` },
        h('div', { class: 'thumb' }, m.thumb ? h('img', { src: m.thumb, alt: '' }) : '…'),
        h('div', { class: 'info' },
          h('div', { class: 'name' }, m.name),
          h('div', { class: 'meta' }, `${m.fileName} · 뼈 ${m.bones} · 클립 ${counts[i]}`),
          h('div', { class: 'badges' },
            h('span', { class: `badge ${ok ? 'ok' : 'bad'}` }, ok ? 'Humanoid 호환' : `Humanoid 필수 뼈 ${m.missing.length}개 없음`),
            m.builtin && h('span', { class: 'badge' }, '내장'),
          ),
        ),
        !m.builtin && h('button', {
          class: 'btn sm danger del', title: '목록에서 삭제',
          onclick: async e => {
            e.stopPropagation();
            if (!confirm(`'${m.name}' 모델과 클립 ${counts[i]}개를 이 브라우저에서 삭제할까요? 되돌릴 수 없습니다.`)) return;
            await deleteModel(m.id);
            render();
          },
        }, '삭제'),
      ));
    });
    grid.append(h('div', { class: 'card add', onclick: async () => doImport(await pickFile('.glb,.gltf,.fbx', true)) },
      h('div', {},
        h('div', { class: 'plus' }, '＋'),
        h('div', { style: { fontWeight: 600, color: 'var(--text)', marginBottom: '6px' } }, '모델 추가'),
        h('div', {}, '리깅된 휴머노이드 GLB·GLTF·FBX 파일을 여기로 끌어다 놓거나 클릭하세요'),
        h('div', { class: 'note' }, 'Mixamo·VRoid(GLB 변환)·Blender 리그를 지원합니다. 파일은 이 브라우저에만 저장됩니다.'),
      ),
    ));
  }

  const onDragOver = e => { e.preventDefault(); veil.classList.remove('hidden'); };
  const onDragLeave = e => { if (!e.relatedTarget) veil.classList.add('hidden'); };
  const onDrop = e => { e.preventDefault(); veil.classList.add('hidden'); doImport([...e.dataTransfer.files]); };
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('drop', onDrop);

  await render();
  return {
    dispose() {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    },
  };
}
