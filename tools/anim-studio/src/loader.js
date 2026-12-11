// 모델·애니메이션 파일 읽기(GLB/GLTF/FBX/BVH)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';
import { createMannequin } from './mannequin.js';

export const BUILTIN_ID = 'builtin:mannequin';
export const MODEL_EXT = ['glb', 'gltf', 'fbx'];
export const ANIM_EXT = ['glb', 'gltf', 'fbx', 'bvh'];

export const extOf = name => (name.split('.').pop() || '').toLowerCase();

/** 파일 → { root: Object3D, animations: AnimationClip[] } */
export async function parseFile(name, data) {
  const ext = extOf(name);
  if (ext === 'glb' || ext === 'gltf') {
    const buf = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(buf, '');
    return { root: gltf.scene, animations: gltf.animations || [] };
  }
  if (ext === 'fbx') {
    const buf = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
    const obj = new FBXLoader().parse(buf, '');
    return { root: obj, animations: obj.animations || [] };
  }
  if (ext === 'bvh') {
    const text = typeof data === 'string' ? data : await data.text();
    const { skeleton, clip } = new BVHLoader().parse(text);
    const root = new THREE.Group();
    root.add(skeleton.bones[0]);
    const ft = Number((text.match(/Frame Time:\s*([\d.]+)/) || [])[1]) || 1 / 30;
    clip.userData = { fps: Math.round(1 / ft) };
    return { root, animations: [clip] };
  }
  throw new Error(`지원하지 않는 형식입니다: .${ext}`);
}

export function countBones(root) {
  let n = 0;
  root.traverse(o => { if (o.isBone) n++; });
  return n;
}

/** 모델 레코드 → 장면에 넣을 루트 */
export async function loadModelRoot(record) {
  if (record.id === BUILTIN_ID) return { root: createMannequin(), animations: [] };
  const { root, animations } = await parseFile(record.fileName, record.blob);
  root.traverse(o => {
    if (o.isMesh) {
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      o.material = Array.isArray(o.material) ? mats.map(m => m.clone()) : mats[0].clone();
    }
  });
  return { root, animations };
}

/** 모델 크기를 재서 1단위가 몇 미터인지 추정(FBX는 보통 cm) */
export function measure(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse(o => {
    if (o.isBone) box.expandByPoint(o.getWorldPosition(new THREE.Vector3()));
    else if (o.isMesh) box.expandByObject(o);
  });
  const h = box.getSize(new THREE.Vector3()).y || 1;
  const unit = h > 20 ? 0.01 : 1; // 키가 20단위를 넘으면 cm로 본다
  return { box, height: h * unit, unit };
}
