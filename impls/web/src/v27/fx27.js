import * as THREE from 'three';

// P27 시각 효과: 불꽃·피격 파편·처치 터짐·빛기둥·충격파. 점 하나하나를 버퍼에 담아 한 번에 그린다.
const MAX = 1800;

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.tex = dotTexture();
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 3);
    this.size = new Float32Array(MAX);
    this.p = [];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex }, scale: { value: 420 } },
      vertexShader: `
        attribute float size; varying vec3 vC;
        uniform float scale;
        void main() {
          vC = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; varying vec3 vC;
        void main() { vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.a, t.a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.geo = geo;
    this.rings = [];
    this.pillars = [];
    this.c = new THREE.Color();
  }

  emit(n, o) {
    for (let i = 0; i < n && this.p.length < MAX; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (o.speed || 4) * (0.4 + Math.random() * 0.8);
      const up = o.up ?? 3;
      this.p.push({
        x: o.x + (Math.random() - 0.5) * (o.spread || 0.3),
        y: (o.y ?? 0.8) + (Math.random() - 0.5) * (o.spreadY || 0.3),
        z: o.z + (Math.random() - 0.5) * (o.spread || 0.3),
        vx: Math.cos(a) * sp * (o.flat ?? 1) + (o.vx || 0),
        vy: up * (0.5 + Math.random()),
        vz: Math.sin(a) * sp * (o.flat ?? 1) + (o.vz || 0),
        g: o.gravity ?? 9,
        drag: o.drag ?? 2,
        life: (o.life || 0.6) * (0.6 + Math.random() * 0.6),
        t: 0,
        s: (o.size || 0.5) * (0.6 + Math.random() * 0.8),
        c: new THREE.Color(o.color ?? 0xffffff),
        c2: o.color2 != null ? new THREE.Color(o.color2) : null,
      });
    }
  }

  // 벤 자리: 하얀 불똥과 마물 색 파편
  hit(x, z, color, dir = 0) {
    this.emit(10, { x, z, y: 0.8, color: 0xffffff, color2: color, speed: 6, up: 2.5, life: 0.35, size: 0.35, vx: Math.cos(dir) * 3, vz: Math.sin(dir) * 3 });
    this.emit(6, { x, z, y: 0.7, color, speed: 3, up: 3, life: 0.5, size: 0.5 });
  }

  kill(x, z, color) {
    this.emit(26, { x, z, y: 0.7, color, color2: 0x2a1840, speed: 5, up: 4, life: 0.8, size: 0.6 });
    this.emit(10, { x, z, y: 0.4, color: 0x8a6ad0, speed: 1, up: 2.2, gravity: -1.5, life: 1.4, size: 0.7, drag: 1 });
    this.ring(x, z, color, 2.6, 0.35);
  }

  purify(x, z) {
    this.emit(30, { x, z, y: 0.2, color: 0xd8c8ff, color2: 0x7fe9ff, speed: 1.2, up: 4, gravity: -2, life: 1.3, size: 0.55, drag: 0.6 });
    this.ring(x, z, 0xb59cf0, 3, 0.6);
  }

  chop(x, z) { this.emit(8, { x, z, y: 1.2, color: 0xd9a066, speed: 3, up: 3, life: 0.5, size: 0.3 }); }

  ember(x, z, color) {
    this.emit(1, { x, z, y: 1.6, spread: 0.8, color, color2: 0x552200, speed: 0.4, up: 1.6, gravity: -2.2, drag: 0.4, life: 1.6, size: 0.28 });
  }

  dust(x, z) { this.emit(6, { x, z, y: 0.15, color: 0x8a8070, speed: 2.5, up: 0.6, gravity: 2, life: 0.4, size: 0.5, flat: 1 }); }

  // 빛기둥: 빌드가 켜질 때, 보석을 얻을 때
  pillar(x, z, color, h = 30, life = 2.2) {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 2.2, h, 24, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    m.position.set(x, h / 2, z);
    this.scene.add(m);
    this.pillars.push({ m, t: 0, life });
    this.emit(60, { x, z, y: 0.5, spread: 3, color, color2: 0xffffff, speed: 2, up: 8, gravity: -1, drag: 0.5, life: 2, size: 0.7 });
    this.ring(x, z, color, 14, 1.1);
  }

  ring(x, z, color, r = 6, life = 0.6) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.08, z);
    this.scene.add(m);
    this.rings.push({ m, t: 0, life, r });
  }

  update(dt) {
    const P = this.p;
    let n = 0;
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      q.t += dt;
      if (q.t >= q.life) continue;
      const k = Math.exp(-q.drag * dt);
      q.vx *= k; q.vz *= k;
      q.vy -= q.g * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.05) { q.y = 0.05; q.vy *= -0.3; }
      const f = 1 - q.t / q.life;
      this.c.copy(q.c);
      if (q.c2) this.c.lerp(q.c2, q.t / q.life);
      this.pos[n * 3] = q.x; this.pos[n * 3 + 1] = q.y; this.pos[n * 3 + 2] = q.z;
      this.col[n * 3] = this.c.r * f; this.col[n * 3 + 1] = this.c.g * f; this.col[n * 3 + 2] = this.c.b * f;
      this.size[n] = q.s * (0.4 + 0.6 * f);
      P[n++] = q;
    }
    P.length = n;
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.rings = this.rings.filter((r) => {
      r.t += dt;
      const f = r.t / r.life;
      if (f >= 1) { this.scene.remove(r.m); r.m.geometry.dispose(); return false; }
      const e = 1 - (1 - f) ** 3;
      r.m.scale.setScalar(0.2 + e * r.r);
      r.m.material.opacity = 0.9 * (1 - f);
      return true;
    });
    this.pillars = this.pillars.filter((p) => {
      p.t += dt;
      const f = p.t / p.life;
      if (f >= 1) { this.scene.remove(p.m); p.m.geometry.dispose(); return false; }
      p.m.material.opacity = Math.sin(Math.PI * Math.min(1, f * 1.3)) * 0.55;
      p.m.scale.set(1 - f * 0.5, 1, 1 - f * 0.5);
      return true;
    });
  }
}
