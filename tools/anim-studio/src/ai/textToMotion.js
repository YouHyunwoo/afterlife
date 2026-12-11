// 텍스트 → 모션: Hugging Face Space를 브라우저에서 직접 호출한다(서버 불필요).
//  - MoMask (CVPR 2024, MIT): CPU Space, 무료·계정 불필요, BVH 반환
//  - HY-Motion 1.0 (Tencent, 2025-12): ZeroGPU Space, 익명 할당량이 작아 HF 토큰 권장, FBX 반환
import * as THREE from 'three';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { sourceFromAnimation } from '../retarget.js';

const MOMASK = 'https://meyourhint-momask.hf.space';
const HYMOTION = 'https://tencent-hy-motion-1-0.hf.space';

export async function momask({ prompt, seconds = 0, ik = true, signal }) {
  const res = await fetch(`${MOMASK}/run/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // fn_index 3 = Generate 버튼(입력: 프롬프트, 길이, 후처리)
    body: JSON.stringify({ fn_index: 3, data: [prompt, String(seconds || 0), ik ? 'IK' : 'Raw'] }),
    signal,
  });
  if (!res.ok) throw new Error(`MoMask 서버 응답 오류 (${res.status}). Space가 잠들어 있으면 1~2분 뒤 다시 시도하세요.`);
  const json = await res.json();
  const html = String(json?.data?.[0] ?? '');
  const m = html.match(/href="file\/([^"]+\.bvh)"/);
  if (!m) throw new Error('MoMask 결과에서 BVH 파일을 찾지 못했습니다.');
  const bvhRes = await fetch(`${MOMASK}/file=${m[1]}`, { signal });
  if (!bvhRes.ok) throw new Error('BVH 파일을 내려받지 못했습니다.');
  const text = await bvhRes.text();
  return { text, source: sourceFromBVH(text) };
}

export function sourceFromBVH(text) {
  const { skeleton, clip } = new BVHLoader().parse(text);
  const ft = Number((text.match(/Frame Time:\s*([\d.]+)/) || [])[1]) || 1 / 30;
  const fps = Math.round(1 / ft);
  const root = new THREE.Group();
  root.add(skeleton.bones[0]);
  return sourceFromAnimation(root, clip, fps);
}

async function readSSE(res) {
  const text = await res.text();
  const events = text.split('\n\n').map(block => {
    const ev = (block.match(/^event: (.*)$/m) || [])[1];
    const data = (block.match(/^data: (.*)$/m) || [])[1];
    return { ev, data };
  });
  const err = events.find(e => e.ev === 'error');
  if (err) {
    let msg = err.data;
    try { msg = JSON.parse(err.data)?.error || msg; } catch { /* 원문 유지 */ }
    throw new Error(`HY-Motion: ${msg || '서버 오류'}`);
  }
  const done = events.find(e => e.ev === 'complete');
  if (!done) throw new Error('HY-Motion 응답이 완료되지 않았습니다.');
  return JSON.parse(done.data);
}

export async function hyMotion({ prompt, seconds = 4, token, signal }) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const start = await fetch(`${HYMOTION}/gradio_api/call/generate_motion_func`, {
    method: 'POST', headers, signal,
    body: JSON.stringify({ data: [prompt, prompt, '0', Math.min(12, Math.max(0.5, seconds || 4)), 5] }),
  });
  if (!start.ok) throw new Error(`HY-Motion 요청 실패 (${start.status})`);
  const { event_id } = await start.json();
  const res = await fetch(`${HYMOTION}/gradio_api/call/generate_motion_func/${event_id}`, { headers, signal });
  const data = await readSSE(res);
  let file = data[1];
  if (Array.isArray(file)) file = file[0];
  const url = file?.url || (file?.path && `${HYMOTION}/gradio_api/file=${file.path}`);
  if (!url) throw new Error('HY-Motion 결과에서 FBX 파일을 찾지 못했습니다.');
  const fbxRes = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal });
  if (!fbxRes.ok) throw new Error('HY-Motion FBX를 내려받지 못했습니다.');
  const buf = await fbxRes.arrayBuffer();
  const obj = new FBXLoader().parse(buf, '');
  if (!obj.animations?.length) throw new Error('HY-Motion FBX에 애니메이션이 없습니다.');
  return { source: sourceFromAnimation(obj, obj.animations[0], 30) };
}
