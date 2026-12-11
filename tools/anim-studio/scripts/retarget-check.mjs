// 검증용: BVH 원본과 마네킹 리타깃 결과의 관절 높이를 비교. 사용법: node scripts/retarget-check.mjs <bvh>
import fs from 'node:fs';
import * as THREE from 'three';
import { createMannequin } from '../src/mannequin.js';
import { makeRig, applyClip } from '../src/clip.js';
import { prepareTarget, bakeClip } from '../src/retarget.js';
import { sourceFromBVH } from '../src/ai/textToMotion.js';
const src = sourceFromBVH(fs.readFileSync(process.argv[2], 'utf8'));
const rig = makeRig(createMannequin());
const clip = bakeClip(prepareTarget(rig), src, {});
const v = new THREE.Vector3();
let best = 0, bi = 0;
src.frames.forEach((f, i) => { const d = f.pos.rHand.y - f.pos.head.y; if (d > best || i === 0) { best = d; bi = i; } });
for (const i of [0, bi]) {
  const p = src.frames[i].pos;
  applyClip(rig, clip, i); rig.root.updateMatrixWorld(true);
  const w = n => rig.byName[n].getWorldPosition(v).clone();
  const dir = (a, b) => b.clone().sub(a).normalize().toArray().map(x => x.toFixed(2)).join(',');
  console.log('frame', i);
  console.log('  src rUpperArm dir', dir(p.rArm, p.rFore), ' fore', dir(p.rFore, p.rHand));
  console.log('  tgt rUpperArm dir', dir(w('RightArm'), w('RightForeArm')), ' fore', dir(w('RightForeArm'), w('RightHand')));
  console.log('  src hips basis across', dir(p.rUpLeg, p.lUpLeg), 'tgt', dir(w('RightUpLeg'), w('LeftUpLeg')));
}
