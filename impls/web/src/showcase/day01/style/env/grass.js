// [E4] 빌보드 풀(GrassGeometry + GrassPass.hlsl): 풀·숲 칸에 16×16 픽셀 스프라이트 4종을 카메라 쪽으로 세운다.
//   배치   칸마다 7×7 지터 격자(.128), 군락 노이즈로 확률 .035~.88(숲 .94), 장애물·자원 둘레는 비운다.
//   종류   드문 풀(키 큰·마른·흰 끝)·꽃(꽃 군락에서 18%)·숲 고사리 3종. 끝 색만 바꾸고 뿌리 색은 지형 색 맵에서 가져온다.
//   흔들림 [E1] 바람: 카메라 옆 방향으로 휘고(sway), 깊이 방향으로 눕는다(tilt). Perlin 두 겹으로 개체마다 다르다.
//   조명   [L1] 계조 .25·양자화 .25(표면보다 약하게) + [L2] 그림자 + [L3] 밤. [H2] 커서가 지나가면 밀린다.
import * as THREE from 'three';
import { G } from '../core/globals.js';
import { chunk } from '../core/chunk.js';
import { SPACE } from '../core/space.js';
import { smooth01, inverseLerp } from '../core/math.js';
import { NetRandom, unityPerlin, tileSeed } from '../core/random.js';
import { LAYER_OPAQUE } from '../core/layers.js';
import { terrainHeight, biomeAt, Biome, MAP } from '../world/day01-map.js';
import { WIND } from './wind.js';
import { TOON } from '../light/toon.js';
import { SHADOW } from '../light/sun-shadow.js';
import { NIGHT } from '../light/night.js';
import { HOVER_GRASS } from '../hover/grass-bend.js';
import g0 from '../../data/tex/Grass0.png?url';
import g1 from '../../data/tex/Grass1.png?url';
import g2 from '../../data/tex/Grass2.png?url';
import g3 from '../../data/tex/Grass3.png?url';

// GrassGeometry.Cluster / FlowerCluster: 풀 군락(0~1)과 꽃 군락
export const cluster = (x, z) => smooth01(inverseLerp(0.34, 0.66, unityPerlin(x * 0.62 + 19.4, z * 0.62 + 31.8)));
export const flowerCluster = (x, z) => smooth01(inverseLerp(0.48, 0.67, unityPerlin(x * 0.91 + 73.1, z * 0.91 + 8.6)));

// 셰이더 안 개체별 노이즈(흔들림·꽃 색)
const GRASS_NOISE = chunk('GRASS_NOISE', [], /* glsl */`
vec2 Gradient(vec2 p) { float a = fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453) * 6.2831853; return vec2(cos(a), sin(a)); }
float Perlin(vec2 p) {
  vec2 cell = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float a = dot(Gradient(cell), f), b = dot(Gradient(cell + vec2(1, 0)), f - vec2(1, 0));
  float c = dot(Gradient(cell + vec2(0, 1)), f - vec2(0, 1)), d = dot(Gradient(cell + 1.), f - 1.);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`);

const GRASS_VERT = /* glsl */`
${SPACE}
${WIND}
${HOVER_GRASS}
${GRASS_NOISE}
attribute vec2 aSize; attribute vec3 aType; attribute vec3 aTint;
uniform float uGrassSize;
varying vec2 vUv; varying vec3 vW; varying vec3 vWT; varying vec2 vSeed; varying vec3 vType; varying vec3 vTint; varying vec3 vN;
void main() {
  vec2 size = aSize * uGrassSize;
  vec3 anchor = toU((modelMatrix * vec4(position, 1.)).xyz);
  vSeed = vec2(-position.x, position.z); // 원본 로컬 좌표(Unity)
  vType = aType; vTint = SRGBToLinear(aTint);
  vN = dirU(normal);
  vec3 right = normalize(vec3(uCamRightU.x, 0, uCamRightU.z));
  vec3 away = normalize(cross(right, vec3(0, 1, 0)));
  vec2 flow = WindAt(anchor);
  vec2 timeFlow = uWind.xy * uWind.z * .32;
  float flutter = Perlin(vSeed * 2.3 - timeFlow + 13.);
  float sway = (dot(flow, right.xz) * .11 + flutter * .04) * size.y / .3;
  float tilt = dot(flow, away.xz) * .42 + Perlin(vSeed * .6 - timeFlow + 47.) * .22;
  float depth = sin(tilt) * size.y * uv.y;
  float perspective = 1. / (1. + depth * 1.4);
  float horizontal = (uv.x - .5) * size.x * perspective + sway * uv.y;
  float height = cos(tilt) * size.y * uv.y * perspective;
  vec3 W = anchor + right * horizontal + vec3(0, height, 0) + away * depth;
  W += HoverGrass(anchor, size.y, uv.y);
  vW = W; vWT = fromU(W); vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWT, 1.);
}`;
const GRASS_FRAG = /* glsl */`
${SPACE}
${TOON}
${SHADOW}
${NIGHT}
${GRASS_NOISE}
uniform sampler2D uGrass0, uGrass1, uGrass2, uGrass3;
varying vec2 vUv; varying vec3 vW; varying vec3 vWT; varying vec2 vSeed; varying vec3 vType; varying vec3 vTint; varying vec3 vN;
float GrassAlpha(vec2 uv, float index) {
  if (index < .5) return texture2D(uGrass0, (vec2(4, 4) + uv * vec2(9, 9)) / 16.).a;
  if (index < 1.5) return texture2D(uGrass1, (vec2(5, 3) + uv * vec2(5, 4)) / 16.).a;
  if (index < 2.5) return texture2D(uGrass2, (vec2(1, 4) + uv * vec2(14, 9)) / 16.).a;
  return texture2D(uGrass3, (vec2(4, 2) + uv * vec2(8, 14)) / 16.).a;
}
void main() {
  float mask = GrassAlpha(vUv, vType.z) - .5;
  float flower = 0.;
  if (vType.y > 3.5 && vType.y < 4.5) {
    vec2 fd = (vUv - vec2(.5, .77)) * vec2(1, 1.25);
    float angle = atan(fd.y, fd.x);
    flower = .135 + .035 * cos(angle * 5.) - length(fd);
    float stem = min(.022 - abs(vUv.x - .5), .77 - vUv.y);
    mask = max(stem, flower);
  }
  if (mask < 0.) discard;
  float tips = smoothstep(.1, .8, vUv.y);
  vec3 color = vTint * mix(1., vType.x, tips);
  vec3 accent = color;
  if (vType.y > .5 && vType.y < 1.5) accent = vec3(.38, .29, .14);
  else if (vType.y > 1.5 && vType.y < 2.5) accent = vec3(.018, .025, .020);
  else if (vType.y > 2.5 && vType.y < 3.5) accent = vec3(.80, .84, .76);
  if (vType.y > .5 && vType.y < 3.5) color = mix(color, accent, tips);
  if (vType.y > 4.5) {
    vec3 forestTip = vType.y < 5.5 ? vTint * vec3(.65, 1.08, 1.15) : vType.y < 6.5 ? vTint * vec3(.82, .86, .55) : vTint * vec3(1.2, .70, 1.28);
    color = mix(color, forestTip, tips * .8);
  }
  if (vType.y > 3.5 && vType.y < 4.5 && flower > 0.) color = mix(vec3(.64, .39, .57), vec3(.90, .83, .57), step(0., Perlin(vSeed * 3. + 23.)));
  color = ToonLit(color, ToonShade(normalize(vN), .25), SunShadow(vWT, vec3(0, 1, 0)));
  color = Posterize31(color, .25);
  gl_FragColor = vec4(SurfaceLighting(color, vW, 0.), 1);
}`;
export function grassMaterial(textures) {
  return new THREE.ShaderMaterial({
    uniforms: { ...G, uGrassSize: { value: 1 }, uGrass0: { value: textures[0] }, uGrass1: { value: textures[1] }, uGrass2: { value: textures[2] }, uGrass3: { value: textures[3] } },
    vertexShader: GRASS_VERT, fragmentShader: GRASS_FRAG, side: THREE.DoubleSide,
  });
}


export async function loadGrassTextures() {
  const loader = new THREE.TextureLoader();
  const tex = await Promise.all([g0, g1, g2, g3].map((u) => loader.loadAsync(u)));
  for (const t of tex) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; }
  return tex;
}

const DECOR_FLOWER = (name) => (name === 'Flowers_Pivot' || name.startsWith('TileDecoration_Flowers_') ? true : name === 'Fern_Pivot' || name.startsWith('TileDecoration_Ferns_') ? false : null);

export function buildGrass(stage, ctx, textures, blend) {
  // 장애물: Environment 아래 렌더러 경계 + .28, 자원: ClickableResources 자식 위치 반경 .32
  const obstacles = [];
  const env = stage.byName('Environment');
  env.updateMatrixWorld(true);
  env.traverse((o) => { if (o.isMesh && o.visible) { const b = new THREE.Box3().setFromObject(o); b.expandByScalar(0.14); obstacles.push(b); } });
  const resources = stage.byName('ClickableResources').children.map((c) => c.getWorldPosition(new THREE.Vector3()));
  const flat = new Set();
  for (const t of stage.tiles) {
    const nm = ctx.data.meshes[t.userData.meshKey]?.name || '';
    if (nm.endsWith('_Flat')) { const p = t.getWorldPosition(new THREE.Vector3()); flat.add(Math.floor(-p.x) + ',' + Math.floor(p.z)); }
  }
  const pos = [], uv = [], size = [], type = [], tint = [], nrm = [], idx = [];
  const contacts = new Map();
  const grassRandom = new NetRandom(70421);
  for (let z = MAP.minZ; z < MAP.minZ + MAP.depth; z++) for (let x = MAP.minX; x < MAP.minX + MAP.width; x++) {
    const biome = biomeAt(x, z);
    const forest = biome === Biome.Forest;
    if (biome !== Biome.Grass && !forest) continue;
    const random = forest ? new NetRandom(tileSeed(x, z)) : grassRandom;
    const samples = 7, spacing = 0.128;
    for (let j = 0; j < samples; j++) for (let i = 0; i < samples; i++) {
      const px = Math.fround(x + 0.055 + (i + random.nextFloat() * 0.8) * spacing);
      const pz = Math.fround(z + 0.055 + (j + random.nextFloat() * 0.8) * spacing);
      const probability = (1 - cluster(px, pz)) * 0.035 + cluster(px, pz) * (forest ? 0.94 : 0.88);
      if (random.nextDouble() > probability) continue;
      const h = flat.has(x + ',' + z) ? 0 : terrainHeight(px, pz);
      const local = new THREE.Vector3(-px, h + 0.007, pz); // three 좌표(스테이지 = 월드)
      let blocked = false;
      for (const b of obstacles) if (local.x >= b.min.x && local.x <= b.max.x && local.z >= b.min.z && local.z <= b.max.z) { blocked = true; break; }
      if (!blocked) for (const r of resources) { const dx = r.x - local.x, dz = r.z - local.z; if (dx * dx + dz * dz < 0.32 * 0.32) { blocked = true; break; } }
      if (blocked) continue;
      const sprite = random.next(4);
      const pixelSize = 0.020 + random.nextFloat() * 0.009;
      let width = [9, 5, 14, 8][sprite] * pixelSize;
      let height = [9, 4, 9, 14][sprite] * pixelSize;
      const rare = random.nextFloat();
      let kind;
      kind = rare < 0.02 ? 1 : rare < 0.03 ? 2 : rare < 0.04 ? 3 : rare < 0.04 + 0.18 * flowerCluster(px, pz) ? 4 : 0;
      if (forest) kind = rare < 0.08 ? 5 : rare < 0.14 ? 6 : rare < 0.17 ? 7 : 0;
      if (kind === 5) { height *= 1.6; width *= 0.85; }
      if (kind === 6) { height *= 0.6; width *= 1.3; }
      if (kind === 7) height *= 1.15;
      if (kind === 4) width = 0.20;
      if (kind === 1) height *= 1.55;
      if (kind === 2 || kind === 3) { height *= 0.55; width *= 0.85; }
      const cellKey = Math.floor(local.x) + ',' + Math.floor(local.z);
      if (!contacts.has(cellKey)) contacts.set(cellKey, []);
      contacts.get(cellKey).push([local.x, local.z, width * 0.5 + 0.04]);
      const toneNoise = unityPerlin(px * 0.8 + 47.2, pz * 0.8 + 13.7);
      const tone = toneNoise < 0.42 ? 0.88 : toneNoise < 0.58 ? 1 : 1.12;
      const ground = blend.get(Math.min(blend.w - 1, Math.max(0, Math.floor((px + 6) / 12 * blend.w))), Math.min(blend.h - 1, Math.max(0, Math.floor((pz + 5) / 10 * blend.h))));
      let n = [0, 1, 0];
      if (!flat.has(x + ',' + z)) {
        const dx = (terrainHeight(px + 0.005, pz) - terrainHeight(px - 0.005, pz)) / 0.01;
        const dz = (terrainHeight(px, pz + 0.005) - terrainHeight(px, pz - 0.005)) / 0.01;
        const l = Math.hypot(dx, 1, dz); n = [dx / l, 1 / l, -dz / l]; // Unity (-dx,1,-dz) → three x 반전
      }
      const first = pos.length / 3;
      for (let c = 0; c < 4; c++) {
        pos.push(local.x, local.y, local.z);
        uv.push(c === 1 || c === 2 ? 1 : 0, c >= 2 ? 1 : 0);
        size.push(width, height); type.push(tone, kind, sprite); tint.push(...ground); nrm.push(...n);
      }
      idx.push(first, first + 2, first + 1, first, first + 3, first + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 2));
  g.setAttribute('aType', new THREE.Float32BufferAttribute(type, 3));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);
  const mesh = new THREE.Mesh(g, grassMaterial(textures));
  mesh.name = 'BillboardGrass'; mesh.frustumCulled = false; mesh.layers.set(LAYER_OPAQUE);
  // 군락 밖의 꽃·고사리 장식은 숨긴다(GrassRenderer.DecorationVisible)
  const suppressed = [];
  stage.objs.forEach((o) => {
    const fl = DECOR_FLOWER(o.name);
    if (fl === null || !o.visible) return;
    const p = o.getWorldPosition(new THREE.Vector3());
    const v = fl ? flowerCluster(-p.x, p.z) : cluster(-p.x, p.z);
    if (v >= 0.3) return;
    o.visible = false; suppressed.push(o);
  });
  const hasGrassAt = (w, scale = 1) => {
    const x = Math.floor(w.x), z = Math.floor(w.z);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      for (const c of contacts.get((x + dx) + ',' + (z + dz)) || []) {
        const ex = w.x - c[0], ez = w.z - c[1], r = (c[2] - 0.04) * scale + 0.04;
        if (ex * ex + ez * ez <= r * r) return true;
      }
    }
    return false;
  };
  return { mesh, count: idx.length / 6, suppressed, hasGrassAt };
}
