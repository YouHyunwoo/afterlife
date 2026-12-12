// 검증용: 마네킹에 BVH를 리타깃해 FBX/요약을 출력한다. 사용법: node scripts/export-test.mjs <bvh> <outDir>
import fs from 'node:fs';
import path from 'node:path';
import { createMannequin } from '../src/mannequin.js';
import { makeRig, reduceKeys, applyClip } from '../src/clip.js';
import { mapHumanoid, missingRequired } from '../src/humanoid.js';
import { prepareTarget, bakeClip } from '../src/retarget.js';
import { sourceFromBVH } from '../src/ai/textToMotion.js';
import { exportFBX } from '../src/export/fbx.js';

const [bvhPath, outDir] = process.argv.slice(2);
const rig = makeRig(createMannequin());
const map = mapHumanoid(rig.bones);
console.log('mannequin map', Object.keys(map).length, 'missing', missingRequired(map));
const src = sourceFromBVH(fs.readFileSync(bvhPath, 'utf8'));
const bmap = src.frames.length;
console.log('bvh frames', bmap, 'fps', src.fps, 'keys', Object.keys(src.frames[0].pos).join(','));
const target = prepareTarget(rig);
const clip = bakeClip(target, src, { name: 'MoMaskTest' });
console.log('baked tracks', Object.keys(clip.tracks).length, 'frames', clip.frames);
const removed = reduceKeys(clip, 0.5);
console.log('reduced keys', removed);
// 중간 프레임 손 위치 확인
applyClip(rig, clip, Math.floor(clip.frames / 2));
rig.root.updateMatrixWorld(true);
for (const n of ['Hips', 'LeftHand', 'RightHand', 'LeftFoot', 'Head']) {
  const p = rig.byName[n].getWorldPosition(new (await import('three')).Vector3());
  console.log(n, p.toArray().map(v => v.toFixed(2)).join(','));
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'MannequinMoMask.fbx'), exportFBX({ rig, clips: [clip], fps: 30, name: 'Mannequin' }));
console.log('written');
