import * as THREE from 'three';
import { PixelPass, fitOrtho } from './pixel.js';

const ELEVATION = THREE.MathUtils.degToRad(56);

// 렌더러·카메라·조명·지면과 마우스 지면 좌표를 담당한다.
export class World {
  constructor(container, mapSize) {
    this.container = container;
    this.mapSize = mapSize;
    this.half = mapSize / 2;

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    this.canvas = r.domElement;

    const s = (this.scene = new THREE.Scene());
    this.bgDay = new THREE.Color(0x1d2536);
    this.bgNight = new THREE.Color(0x04050a);
    s.background = this.bgDay.clone();
    s.fog = new THREE.Fog(s.background.clone(), 70 * Math.max(1, mapSize / 56), 150 * Math.max(1, mapSize / 56));

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
    this.perspCam = this.camera;
    // 픽셀아트를 켜면 원근 없는 평행 투영으로 바꾼다(같은 자리·같은 보이는 크기)
    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 400);
    this.target = new THREE.Vector3();
    this.distance = 50;
    this.elev = ELEVATION; // 내려다보는 각(P22 지도 보기는 멀어질수록 위에서 똑바로)
    this.yaw = 0; // 0이면 정면, π/4면 쿼터뷰
    this.shake = 0;

    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x202018, 1.0);
    s.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(0xffefd2, 1.8));
    sun.position.set(25, 45, 15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -this.half - 4; sc.right = this.half + 4; sc.top = this.half + 4; sc.bottom = -this.half - 4;
    sc.near = 1; sc.far = 160 * Math.max(1, mapSize / 56);
    s.add(sun, sun.target);
    this.sunDay = new THREE.Color(0xffefd2);
    this.sunNight = new THREE.Color(0x6f86d6);

    this.groundDay = new THREE.Color(0x3f4c36);
    this.groundNight = new THREE.Color(0x1a2130);
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(mapSize, mapSize),
      new THREE.MeshStandardMaterial({ color: this.groundDay.clone(), roughness: 1 }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    s.add(this.ground);

    // 시험 구역 바깥의 어둠
    const voidMesh = new THREE.Mesh(
      new THREE.RingGeometry(mapSize * 0.7072, mapSize * 3, 4, 1),
      new THREE.MeshBasicMaterial({ color: 0x06070c }),
    );
    voidMesh.rotation.x = -Math.PI / 2;
    voidMesh.rotation.z = Math.PI / 4;
    voidMesh.position.y = -0.02;
    s.add(voidMesh);

    this.keys = new Set();
    this.ndc = new THREE.Vector2();
    this.pointerInside = false;
    this.mouseGround = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.onKeyDown = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      this.keys.add(e.key.toLowerCase());
    };
    this.onKeyUp = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => this.keys.clear());
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.wheelHook?.(e.deltaY > 0 ? 1 : -1)) return; // P22 지도 단계
      this.distance = THREE.MathUtils.clamp(this.distance * (e.deltaY > 0 ? 1.1 : 0.9), 22, 90 * Math.max(1, this.mapSize / 56));
    }, { passive: false });
    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.pointerInside = true;
    });
    this.canvas.addEventListener('pointerleave', () => { this.pointerInside = false; });
    this.canvas.addEventListener('pointerenter', () => { this.pointerInside = true; });

    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.perspCam.aspect = w / h;
    this.perspCam.updateProjectionMatrix();
    this.width = w;
    this.height = h;
  }

  // f: 1 낮, 0 밤
  setDayFactor(f) {
    this.scene.background.copy(this.bgNight).lerp(this.bgDay, f);
    this.scene.fog.color.copy(this.scene.background);
    this.hemi.intensity = 0.25 + 0.75 * f;
    this.sun.intensity = 0.35 + 1.45 * f;
    this.sun.color.copy(this.sunNight).lerp(this.sunDay, f);
    this.ground.material.color.copy(this.groundNight).lerp(this.groundDay, f);
  }

  update(dt) {
    const k = this.keys;
    const speed = this.distance * 0.9 * dt;
    let dx = 0;
    let dz = 0;
    let f = 0;
    let r = 0;
    if (k.has('w') || k.has('arrowup')) f += 1;
    if (k.has('s') || k.has('arrowdown')) f -= 1;
    if (k.has('a') || k.has('arrowleft')) r -= 1;
    if (k.has('d') || k.has('arrowright')) r += 1;
    // 카메라가 보는 쪽 기준으로 움직인다
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    dx = -sy * f + cy * r;
    dz = -cy * f - sy * r;
    this.target.x = THREE.MathUtils.clamp(this.target.x + dx * speed, -this.half, this.half);
    this.target.z = THREE.MathUtils.clamp(this.target.z + dz * speed, -this.half, this.half);

    const cam = this.perspCam;
    const flat = Math.cos(this.elev) * this.distance;
    cam.position.set(
      this.target.x + Math.sin(this.yaw) * flat,
      Math.sin(this.elev) * this.distance,
      this.target.z + Math.cos(this.yaw) * flat,
    );
    cam.lookAt(this.target);
    cam.userData.snapDist = this.distance;
    cam.updateMatrixWorld();
    if (this.pixelOn) fitOrtho(this.orthoCam, cam, this.distance, this.width / this.height);

    this.raycaster.setFromCamera(this.ndc, this.camera);
    this.raycaster.ray.intersectPlane(this.plane, this.mouseGround);
    // 높낮이 땅: 그 자리 높이의 평면에 몇 번 다시 맞춘다. 게임 좌표는 x·z만 쓰므로 y는 0으로 둔다.
    if (this.heightAt) {
      for (let k = 0; k < 4; k++) {
        this.plane.constant = -this.heightAt(this.mouseGround.x, this.mouseGround.z);
        this.raycaster.ray.intersectPlane(this.plane, this.mouseGround);
      }
      this.plane.constant = 0;
      this.mouseGround.y = 0;
    }

    // 흔들림은 마우스 좌표를 구한 뒤에 적용해 손길 위치가 튀지 않게 한다.
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2);
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.camera.updateMatrixWorld();
    }
  }

  addShake(v) { this.shake = Math.min(0.9, this.shake + v); }

  render() { this.renderScene(this.scene, this.camera); }

  // 픽셀아트 화면(켜고 끄기): 끄면 지금처럼 그대로 그린다
  renderScene(scene, camera) {
    if (this.pixelOn) { (this.pixel ||= new PixelPass(this.renderer)).render(scene, camera); return; }
    this.renderer.render(scene, camera);
  }

  setPixel(on, px) {
    this.pixelOn = on;
    this.camera = on ? this.orthoCam : this.perspCam;
    if (on) fitOrtho(this.orthoCam, this.perspCam, this.distance, this.width / this.height);
    if (px) (this.pixel ||= new PixelPass(this.renderer)).px = px;
  }

  project(v) {
    const p = v.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height, visible: p.z < 1 };
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    this.pixel?.dispose();
    this.renderer.dispose();
  }
}
