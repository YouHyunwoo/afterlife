// 검증용: MoMask 호출 → 원본 BVH의 손 높이 변화를 출력. 사용법: node scripts/momask-check.mjs "<prompt>" [fn_index]
import { sourceFromBVH } from '../src/ai/textToMotion.js';
const [prompt, fn = '3'] = process.argv.slice(2);
const res = await fetch('https://meyourhint-momask.hf.space/run/predict', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fn_index: +fn, data: [prompt, '0', 'IK'] }) });
const j = await res.json();
const html = String(j.data?.[0] ?? JSON.stringify(j).slice(0, 300));
const m = html.match(/href="file\/([^"]+\.bvh)"/);
console.log('file', m?.[1]);
const text = await (await fetch(`https://meyourhint-momask.hf.space/file=${m[1]}`)).text();
const src = sourceFromBVH(text);
let maxR = -9, maxL = -9;
for (const f of src.frames) { maxR = Math.max(maxR, f.pos.rHand.y - f.pos.head.y); maxL = Math.max(maxL, f.pos.lHand.y - f.pos.head.y); }
console.log('frames', src.frames.length, 'max(rHand-head)', maxR.toFixed(2), 'max(lHand-head)', maxL.toFixed(2));
