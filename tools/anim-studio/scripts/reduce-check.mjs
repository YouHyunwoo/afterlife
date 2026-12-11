// 검증용: 키 줄이기 전후 포즈 오차. 사용법: node scripts/reduce-check.mjs <bvh>
import fs from 'node:fs';
import { createMannequin } from '../src/mannequin.js';
import { makeRig, sample, reduceKeys } from '../src/clip.js';
import * as THREE from 'three';
import { prepareTarget, bakeClip } from '../src/retarget.js';
import { sourceFromBVH } from '../src/ai/textToMotion.js';
const rig = makeRig(createMannequin());
const clip = bakeClip(prepareTarget(rig), sourceFromBVH(fs.readFileSync(process.argv[2], 'utf8')), {});
const before = JSON.parse(JSON.stringify(clip));
const n = reduceKeys(clip, 0.6, 0.004);
let worst = 0, where = '';
const a = new THREE.Quaternion(), b = new THREE.Quaternion();
for (const [bone, t] of Object.entries(before.tracks)) {
  if (!t.rot) continue;
  for (let f = 0; f <= clip.frames; f++) {
    sample(t.rot, f, 'rot', a); sample(clip.tracks[bone].rot, f, 'rot', b);
    const d = THREE.MathUtils.radToDeg(a.angleTo(b));
    if (d > worst) { worst = d; where = `${bone}@${f}`; }
  }
}
console.log('removed', n, 'worst deg', worst.toFixed(2), where);
