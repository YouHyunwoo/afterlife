// 대화상자 — 애니메이션 추가(AI 텍스트·AI 영상·파일)와 Unity 내보내기
import { h, modal, toast, download, safeName } from './ui.js';
import { prepareTarget, bakeClip, sourceFromAnimation, canCopyDirect, copyAnimation } from './retarget.js';
import { reduceKeys, uid } from './clip.js';
import { parseFile, extOf, ANIM_EXT } from './loader.js';
import { exportFBX } from './export/fbx.js';
import { exportGLB } from './export/glb.js';

const EXAMPLES = [
  'a person walks forward',
  'a person runs forward',
  'a person waves with the right hand',
  'a person jumps in place',
  'a person sits down',
  'a person kicks with the right leg',
  'a person punches twice',
  'a person dances happily',
];

export function openAddAnimation(ed) {
  let tab = 0;
  let busy = null; // { cancel }
  const prefs = JSON.parse(localStorage.getItem('animstudio.prefs') || '{}');
  const savePrefs = () => localStorage.setItem('animstudio.prefs', JSON.stringify(prefs));

  // 공통 옵션
  const nameInput = h('input', { type: 'text', placeholder: '비워 두면 자동', style: { width: '100%' } });
  const inPlace = h('input', { type: 'checkbox', checked: !!prefs.inPlace });
  const reduce = h('input', { type: 'checkbox', checked: prefs.reduce !== false });
  const common = h('div', {},
    h('div', { class: 'field', style: { gridTemplateColumns: '80px 1fr', marginTop: '14px' } }, h('span', {}, '클립 이름'), nameInput),
    h('div', { class: 'opt-row' },
      h('label', { class: 'check', title: '골반의 수평 이동을 없애 제자리에서 움직이게 합니다(게임 캐릭터용)' }, inPlace, '제자리(수평 이동 제거)'),
      h('label', { class: 'check', title: '촘촘한 키를 모양을 유지하며 줄여 편집하기 쉽게 합니다' }, reduce, '키 줄이기(편집하기 쉽게)'),
    ),
  );

  // ① 텍스트 → 모션
  let engine = prefs.engine || 'momask';
  const prompt = h('textarea', { rows: 3, style: { width: '100%' }, placeholder: '예: a person waves with the right hand' }, prefs.prompt || '');
  const seconds = h('input', { type: 'number', min: 0, max: 12, step: 0.5, value: prefs.seconds ?? 0, style: { width: '90px' } });
  const ik = h('input', { type: 'checkbox', checked: prefs.ik !== false });
  const token = h('input', { type: 'password', placeholder: 'hf_… (선택)', value: prefs.hfToken || '', style: { width: '100%' } });
  const engineBox = (id, title, desc) => {
    const radio = h('input', { type: 'radio', name: 'engine', checked: engine === id });
    const box = h('label', { class: `engine ${engine === id ? 'on' : ''}` }, radio, h('div', {}, h('div', { class: 't' }, title), h('div', { class: 'd', html: desc })));
    radio.addEventListener('change', () => { engine = id; prefs.engine = id; savePrefs(); syncEngine(); });
    return box;
  };
  const eMomask = engineBox('momask', 'MoMask — 기본 (무료·계정 불필요)', 'Hugging Face Space의 CPU 서버에서 생성. 10~60초 걸립니다. 최대 약 9.8초 길이. MIT 라이선스.');
  const eHy = engineBox('hy', 'HY-Motion 1.0 — 고품질 (Tencent, 2025)', '10억 파라미터 모델, ZeroGPU에서 생성. 익명 사용은 하루 무료 시간이 매우 작아 <b>무료 HF 토큰</b> 입력을 권장합니다. 상업 이용은 Tencent 커뮤니티 라이선스를 확인하세요.');
  const tokenRow = h('div', { class: 'field', style: { gridTemplateColumns: '80px 1fr' } }, h('span', {}, 'HF 토큰'), token);
  const ikRow = h('label', { class: 'check', title: '발 미끄러짐을 줄이는 후처리' }, ik, '발 고정 보정(IK)');
  const syncEngine = () => {
    eMomask.classList.toggle('on', engine === 'momask');
    eHy.classList.toggle('on', engine === 'hy');
    tokenRow.classList.toggle('hidden', engine !== 'hy');
    ikRow.classList.toggle('hidden', engine !== 'momask');
  };
  const textPane = h('div', {},
    eMomask, eHy,
    h('div', { class: 'muted', style: { margin: '12px 0 6px' } }, '동작 설명 (영어로 입력)'),
    prompt,
    h('div', { class: 'chips' }, EXAMPLES.map(t => h('span', { class: 'chip', onclick: () => { prompt.value = t; } }, t))),
    h('div', { class: 'opt-row', style: { alignItems: 'center' } },
      h('label', { class: 'check' }, '길이(초)', seconds, h('span', { class: 'dim' }, '0 = 자동')),
      ikRow,
    ),
    tokenRow,
  );
  syncEngine();

  // ② 영상 → 모션
  const video = h('video', { muted: true, playsInline: true, controls: true, class: 'hidden' });
  const overlay = h('canvas', { class: 'hidden' });
  let videoFile = null;
  const vFps = h('select', {}, h('option', { value: 15 }, '15 fps (빠름)'), h('option', { value: 30, selected: true }, '30 fps (부드러움)'));
  const vHeavy = h('input', { type: 'checkbox' });
  const vSmooth = h('select', {}, h('option', { value: 0.2 }, '약하게'), h('option', { value: 0.5, selected: true }, '보통'), h('option', { value: 0.75 }, '강하게'));
  const vDrop = h('div', { class: 'dropzone' }, '전신이 보이는 동영상(MP4·WebM·MOV)을 끌어다 놓거나 클릭하세요');
  const setVideo = f => {
    if (!f || !f.type.startsWith('video/')) return toast('동영상 파일을 고르세요', { error: true });
    videoFile = f;
    video.src = URL.createObjectURL(f);
    video.classList.remove('hidden');
    overlay.classList.remove('hidden');
    vDrop.textContent = `${f.name} — 다른 영상을 쓰려면 클릭`;
    if (!nameInput.value) nameInput.value = f.name.replace(/\.[^.]+$/, '');
  };
  bindDrop(vDrop, 'video/*', files => setVideo(files[0]));
  const videoPane = h('div', {},
    h('div', { class: 'note', style: { marginBottom: '10px', marginTop: 0 } }, 'Google MediaPipe Pose(Apache-2.0)가 이 브라우저 안에서 영상의 3D 자세를 추정합니다. 영상은 외부로 보내지 않습니다(모델 파일만 처음 한 번 내려받음). 카메라가 고정되고 한 사람만 나오는 영상이 가장 정확합니다.'),
    vDrop,
    h('div', { class: 'video-wrap' }, video, overlay),
    h('div', { class: 'opt-row', style: { alignItems: 'center' } },
      h('label', { class: 'check' }, '샘플링', vFps),
      h('label', { class: 'check' }, '떨림 보정', vSmooth),
      h('label', { class: 'check', title: '더 정확하지만 느린 모델' }, vHeavy, '정밀 모델(느림)'),
    ),
  );

  // ③ 파일
  let animFiles = [];
  const fDrop = h('div', { class: 'dropzone' }, 'BVH · FBX · GLB · GLTF 애니메이션 또는 이 도구의 프로젝트 JSON을 끌어다 놓거나 클릭하세요');
  const fList = h('div', { class: 'note' });
  bindDrop(fDrop, ANIM_EXT.map(e => '.' + e).join(',') + ',.json', files => {
    animFiles = files;
    fList.textContent = files.map(f => f.name).join(', ');
    if (!nameInput.value && files.length === 1) nameInput.value = files[0].name.replace(/\.[^.]+$/, '');
  });
  const filePane = h('div', {},
    fDrop, fList,
    h('div', { class: 'note' }, 'Mixamo 등 다른 캐릭터의 애니메이션도 Humanoid 매핑으로 이 모델에 맞게 옮깁니다(리타깃). 같은 뼈대면 그대로 복사합니다.'),
  );

  // 탭·하단
  const panes = [textPane, videoPane, filePane];
  const tabBtns = ['텍스트로 생성 (AI)', '영상으로 생성 (AI)', '파일에서 가져오기'].map((t, i) => h('button', { class: i === 0 ? 'on' : '', onclick: () => setTab(i) }, t));
  const setTab = i => {
    tab = i;
    tabBtns.forEach((b, j) => b.classList.toggle('on', i === j));
    panes.forEach((p, j) => p.classList.toggle('hidden', i !== j));
    goBtn.textContent = i === 2 ? '가져오기' : '생성';
  };
  const status = h('div', { class: 'status' });
  const bar = h('div', {});
  const progress = h('div', { class: 'progress hidden' }, bar);
  const goBtn = h('button', { class: 'btn primary', onclick: () => run() }, '생성');
  const cancelBtn = h('button', { class: 'btn', onclick: () => (busy ? busy.cancel() : dlg.close()) }, '닫기');
  const body = h('div', { class: 'body' }, ...panes, common, progress);
  const dlg = modal('애니메이션 추가', h('div', {}, h('div', { class: 'tabs' }, tabBtns), body), h('footer', {}, status, cancelBtn, goBtn), {
    onClose: () => busy?.cancel(),
  });
  setTab(0);

  const setStatus = (msg, p) => {
    status.textContent = msg;
    progress.classList.toggle('hidden', p == null);
    if (p != null) bar.style.width = `${Math.round(p * 100)}%`;
  };

  const finish = (clip, srcName) => {
    clip.name = nameInput.value.trim() || clip.name || srcName;
    if (reduce.checked) reduceKeys(clip, 0.6, 0.004 / (ed.unit || 1));
    ed.addClip(clip);
  };

  async function run() {
    if (busy) return;
    prefs.inPlace = inPlace.checked; prefs.reduce = reduce.checked;
    const ac = new AbortController();
    let cancelled = false;
    busy = { cancel: () => { cancelled = true; ac.abort(); } };
    goBtn.disabled = true;
    cancelBtn.textContent = '취소';
    try {
      if (tab === 0) {
        const text = prompt.value.trim();
        if (!text) throw new Error('동작 설명을 입력하세요.');
        Object.assign(prefs, { prompt: text, seconds: +seconds.value, ik: ik.checked, hfToken: token.value.trim() });
        savePrefs();
        const t0 = Date.now();
        const timer = setInterval(() => setStatus(`${engine === 'hy' ? 'HY-Motion' : 'MoMask'}이 동작을 만드는 중… ${Math.round((Date.now() - t0) / 1000)}초`, null), 500);
        let src;
        try {
          const mod = await import('./ai/textToMotion.js');
          src = engine === 'hy'
            ? (await mod.hyMotion({ prompt: text, seconds: +seconds.value || 4, token: token.value.trim(), signal: ac.signal })).source
            : (await mod.momask({ prompt: text, seconds: +seconds.value, ik: ik.checked, signal: ac.signal })).source;
        } finally { clearInterval(timer); }
        setStatus('이 모델에 맞게 옮기는 중…', null);
        await tick();
        const clip = bakeClip(prepareTarget(ed.rig), src, { name: text.slice(0, 40), inPlace: inPlace.checked });
        finish(clip, text);
        dlg.close();
      } else if (tab === 1) {
        if (!videoFile) throw new Error('먼저 동영상을 고르세요.');
        setStatus('MediaPipe 모델을 준비하는 중…', 0);
        const { videoToSource } = await import('./ai/videoToMotion.js');
        video.pause();
        const ctx = overlay.getContext('2d');
        const src = await videoToSource(video, {
          fps: +vFps.value, quality: vHeavy.checked ? 'heavy' : 'full', smoothing: +vSmooth.value,
          isCancelled: () => cancelled,
          onProgress: (p, lm) => {
            setStatus(`영상 분석 중… ${Math.round(p * 100)}%`, p);
            drawLandmarks(ctx, overlay, video, lm);
          },
        });
        setStatus('이 모델에 맞게 옮기는 중…', 1);
        await tick();
        const clip = bakeClip(prepareTarget(ed.rig), src, { name: videoFile.name.replace(/\.[^.]+$/, ''), inPlace: true });
        finish(clip, videoFile.name);
        if (src.missing) toast(`사람을 찾지 못한 프레임 ${src.missing}개는 앞 프레임으로 채웠습니다`);
        dlg.close();
      } else {
        if (!animFiles.length) throw new Error('먼저 파일을 고르세요.');
        let added = 0;
        for (const f of animFiles) {
          setStatus(`${f.name} 읽는 중…`, null);
          await tick();
          if (extOf(f.name) === 'json') {
            const data = JSON.parse(await f.text());
            for (const c of data.clips || []) { c.id = uid(); ed.addClip(c, { select: added === 0 }); added++; }
            continue;
          }
          const { root, animations } = await parseFile(f.name, f);
          if (!animations.length) throw new Error(`${f.name}: 애니메이션이 없습니다.`);
          const direct = canCopyDirect(root, ed.rig);
          const target = direct ? null : prepareTarget(ed.rig);
          for (const a of animations) {
            const fps = a.userData?.fps || 30;
            const base = animations.length > 1 ? (a.name || f.name) : f.name.replace(/\.[^.]+$/, '');
            const clip = direct
              ? copyAnimation(root, a, ed.rig, { fps, name: base, inPlace: inPlace.checked })
              : bakeClip(target, sourceFromAnimation(root, a, fps), { name: base, inPlace: inPlace.checked });
            if (animations.length > 1 || animFiles.length > 1) clip.name = base;
            else clip.name = nameInput.value.trim() || base;
            if (reduce.checked) reduceKeys(clip, 0.6, 0.004 / (ed.unit || 1));
            ed.addClip(clip, { select: added === 0 });
            added++;
          }
          toast(`${f.name}: ${direct ? '같은 뼈대 — 그대로 복사' : 'Humanoid 매핑으로 리타깃'}했습니다`);
        }
        dlg.close();
      }
    } catch (e) {
      console.error(e);
      setStatus('', null);
      if (!cancelled) toast(e.name === 'AbortError' ? '취소했습니다.' : e.message, { error: true });
    } finally {
      busy = null;
      goBtn.disabled = false;
      cancelBtn.textContent = '닫기';
    }
  }
}

export function openExport(ed) {
  const prefs = JSON.parse(localStorage.getItem('animstudio.export') || '{}');
  const all = h('input', { type: 'radio', name: 'scope', checked: prefs.all !== false });
  const cur = h('input', { type: 'radio', name: 'scope', checked: prefs.all === false });
  const fmt = (key, title, desc, def) => {
    const cb = h('input', { type: 'checkbox', checked: prefs[key] ?? def });
    return { cb, el: h('label', { class: 'fmt' }, cb, h('div', {}, h('div', { class: 't' }, title), h('div', { class: 'd', html: desc }))) };
  };
  const fFbx = fmt('fbx', 'FBX — Unity 권장', '뼈대 + 클립별 애니메이션 테이크. Unity에 넣고 <b>Rig → Humanoid</b>로 두면 다른 휴머노이드 캐릭터에도 쓸 수 있고, <b>Generic</b>이면 이 모델에 그대로 재생됩니다.', true);
  const fGlb = fmt('glb', 'GLB — 메시 포함 모델 + 애니메이션', 'Blender나 Unity glTFast 패키지에서 열 수 있습니다.', false);
  const fJson = fmt('json', '프로젝트 JSON — 이 도구용 백업', '클립 원본(키) 그대로. 애니메이션 추가 → 파일에서 가져오기로 다시 불러옵니다.', false);
  const fps = h('select', {}, h('option', { value: 30, selected: (prefs.fps ?? 30) === 30 }, '30 fps'), h('option', { value: 60, selected: prefs.fps === 60 }, '60 fps'));
  const status = h('div', { class: 'status' });
  const n = ed.clips.length;

  const body = h('div', { class: 'body' },
    h('div', { class: 'opt-row', style: { marginTop: 0 } },
      h('label', { class: 'check' }, all, `모든 클립 (${n}개)`),
      h('label', { class: 'check' }, cur, `현재 클립만 (${ed.clip?.name ?? '-'})`),
      h('label', { class: 'check', style: { marginLeft: 'auto' } }, '샘플링', fps),
    ),
    h('div', { style: { marginTop: '12px' } }, fFbx.el, fGlb.el, fJson.el),
    h('div', { class: 'section', style: { padding: '12px 0 0', border: 0 } },
      h('h3', {}, 'Unity에서 쓰는 방법'),
      h('ol', { class: 'steps', html: [
        '내보낸 <b>.fbx</b>를 Unity 프로젝트의 Assets 폴더로 끌어다 놓습니다.',
        '파일을 선택 → Inspector <b>Rig</b> 탭 → Animation Type을 <b>Humanoid</b>로 두고 Apply.',
        '<b>Animation</b> 탭에서 클립별로 Loop Time 등을 확인합니다(클립 이름 = 이 도구의 클립 이름).',
        'Animator Controller에 클립을 넣고, 캐릭터(Humanoid)에 연결하면 재생됩니다.',
      ].map(s => `<li>${s}</li>`).join('') }),
    ),
  );
  const go = h('button', { class: 'btn primary' }, '내보내기');
  const dlg = modal('Unity로 내보내기', body, h('footer', {}, status, h('button', { class: 'btn', onclick: () => dlg.close() }, '닫기'), go));

  go.addEventListener('click', async () => {
    const clips = (all.checked ? ed.clips : ed.clip ? [ed.clip] : []).filter(c => Object.keys(c.tracks).length);
    if (!clips.length) return toast('키가 있는 클립이 없습니다. 먼저 자세를 잡고 키를 저장하세요.', { error: true });
    Object.assign(prefs, { all: all.checked, fbx: fFbx.cb.checked, glb: fGlb.cb.checked, json: fJson.cb.checked, fps: +fps.value });
    localStorage.setItem('animstudio.export', JSON.stringify(prefs));
    const base = safeName(ed.record.name) + (clips.length === 1 ? `@${safeName(clips[0].name)}` : '');
    go.disabled = true;
    try {
      ed.pause();
      const files = [];
      if (fFbx.cb.checked) {
        status.textContent = 'FBX 만드는 중…';
        await tick();
        const text = exportFBX({ rig: ed.rig, unit: ed.unit, clips, fps: +fps.value, name: ed.record.name });
        download(`${base}.fbx`, text, 'application/octet-stream');
        files.push('FBX');
      }
      if (fGlb.cb.checked) {
        status.textContent = 'GLB 만드는 중…';
        await tick();
        const glb = await ed.withCleanMaterials(() => exportGLB({ rig: ed.rig, clips }));
        download(`${base}.glb`, glb, 'model/gltf-binary');
        files.push('GLB');
      }
      if (fJson.cb.checked) {
        const data = { tool: 'afterlife-anim-studio', version: 1, model: ed.record.name, bones: ed.rig.bones.map(b => b.name), clips };
        download(`${base}.animstudio.json`, JSON.stringify(data), 'application/json');
        files.push('JSON');
      }
      ed.applyPose();
      if (!files.length) return toast('형식을 하나 이상 고르세요', { error: true });
      toast(`${files.join(' · ')} 내보내기 완료 (클립 ${clips.length}개)`);
      dlg.close();
    } catch (e) {
      console.error(e);
      toast(`내보내기 실패: ${e.message}`, { error: true });
    } finally {
      go.disabled = false;
      status.textContent = '';
    }
  });
}

// ── 보조 ─────────────────────────────────────────────
const tick = () => new Promise(r => setTimeout(r, 30));

function bindDrop(zone, accept, onFiles) {
  zone.addEventListener('click', () => {
    const input = h('input', { type: 'file', accept, multiple: true });
    input.addEventListener('change', () => input.files.length && onFiles([...input.files]));
    input.click();
  });
  zone.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => {
    e.preventDefault(); e.stopPropagation();
    zone.classList.remove('over');
    if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
  });
}

const LINKS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32], [7, 8]];
function drawLandmarks(ctx, canvas, video, lm) {
  const r = video.getBoundingClientRect();
  canvas.width = r.width; canvas.height = r.height;
  ctx.clearRect(0, 0, r.width, r.height);
  if (!lm) return;
  // object-fit: contain 영역 계산
  const vr = video.videoWidth / video.videoHeight, cr = r.width / r.height;
  const w = vr > cr ? r.width : r.height * vr, hh = vr > cr ? r.width / vr : r.height;
  const ox = (r.width - w) / 2, oy = (r.height - hh) / 2;
  const P = i => [ox + lm[i].x * w, oy + lm[i].y * hh];
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#5b9cff';
  for (const [a, b] of LINKS) {
    ctx.beginPath(); ctx.moveTo(...P(a)); ctx.lineTo(...P(b)); ctx.stroke();
  }
  ctx.fillStyle = '#ffc857';
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    const [x, y] = P(i);
    ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
  }
}
