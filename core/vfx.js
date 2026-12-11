// GPU point-sprite particles + simple ring/flash effects.
import * as THREE from 'three';

const VERT = `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
uniform float uScale;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying float vAlpha;
varying vec3 vColor;
uniform float uSoft;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float a = pow(1.0 - d, uSoft) * vAlpha;
  gl_FragColor = vec4(vColor, a);
}`;

/**
 * new Particles(scene, { max=4000, additive=true, soft=1.5 })
 * emit({ pos, vel, color (THREE.Color|hex), size, life, drag, gravity, grow, alpha })
 * update(dt)
 */
export class Particles {
  constructor(scene, o = {}) {
    const max = this.max = o.max ?? 4000;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.alpha0 = new Float32Array(max);
    this.life = new Float32Array(max);
    this.life0 = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.count = 0;
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uScale: { value: window.innerHeight * 0.9 }, uSoft: { value: o.soft ?? 1.5 } },
      transparent: true, depthWrite: false,
      blending: o.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    window.addEventListener('resize', () => { this.mat.uniforms.uScale.value = window.innerHeight * 0.9; });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = o.renderOrder ?? 10;
    scene.add(this.points);
    this._c = new THREE.Color();
  }

  emit(o) {
    if (this.count >= this.max) return;
    const i = this.count++;
    const p = o.pos, v = o.vel;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v ? v.x : 0; this.vel[i * 3 + 1] = v ? v.y : 0; this.vel[i * 3 + 2] = v ? v.z : 0;
    const c = o.color instanceof THREE.Color ? o.color : this._c.set(o.color ?? 0xffffff);
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.size[i] = this.size0[i] = o.size ?? 0.5;
    this.alpha[i] = this.alpha0[i] = o.alpha ?? 1;
    this.life[i] = this.life0[i] = o.life ?? 0.8;
    this.drag[i] = o.drag ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.grow[i] = o.grow ?? 1; // size multiplier at end of life
  }

  /** emit n particles around pos with random spread */
  burst(pos, n, o = {}) {
    const spread = o.spread ?? 3;
    const base = o.vel || null;
    const tmp = new THREE.Vector3();
    const tv = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      tmp.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(spread * (0.3 + Math.random() * 0.7));
      if (o.upBias) tmp.y = Math.abs(tmp.y) * o.upBias;
      if (base) tmp.add(base);
      tv.copy(pos);
      if (o.jitter) tv.add(new THREE.Vector3((Math.random() - .5) * o.jitter, (Math.random() - .5) * o.jitter, (Math.random() - .5) * o.jitter));
      this.emit({ ...o, pos: tv, vel: tmp, size: (o.size ?? 0.5) * (0.6 + Math.random() * 0.8), life: (o.life ?? 0.8) * (0.6 + Math.random() * 0.8) });
    }
  }

  update(dt) {
    let i = 0;
    while (i < this.count) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this._kill(i); continue; }
      const k = i * 3;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[k] *= d; this.vel[k + 1] = this.vel[k + 1] * d + this.grav[i] * dt; this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      if (this.pos[k + 1] < 0.02) { this.pos[k + 1] = 0.02; this.vel[k + 1] *= -0.3; }
      const t = 1 - this.life[i] / this.life0[i];
      this.size[i] = this.size0[i] * (1 + (this.grow[i] - 1) * t);
      this.alpha[i] = this.alpha0[i] * (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9);
      i++;
    }
    const g = this.geo;
    g.setDrawRange(0, this.count);
    g.attributes.position.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
  }

  _kill(i) {
    const j = --this.count;
    if (i === j) return;
    for (let a = 0; a < 3; a++) {
      this.pos[i * 3 + a] = this.pos[j * 3 + a];
      this.vel[i * 3 + a] = this.vel[j * 3 + a];
      this.col[i * 3 + a] = this.col[j * 3 + a];
    }
    this.size[i] = this.size[j]; this.size0[i] = this.size0[j];
    this.alpha[i] = this.alpha[j]; this.alpha0[i] = this.alpha0[j];
    this.life[i] = this.life[j]; this.life0[i] = this.life0[j];
    this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j]; this.grow[i] = this.grow[j];
  }
}

/** Expanding ground ring / shockwave effects. */
export class Rings {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.geo = new THREE.RingGeometry(0.85, 1, 48);
  }
  /** spawn(pos, { color, maxRadius, life, normal (Vector3, default up), opacity }) */
  spawn(pos, o = {}) {
    const mat = new THREE.MeshBasicMaterial({ color: o.color ?? 0xffffff, transparent: true, opacity: o.opacity ?? 0.7, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.Mesh(this.geo, mat);
    m.position.copy(pos);
    const n = o.normal || new THREE.Vector3(0, 1, 0);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    this.scene.add(m);
    this.items.push({ m, t: 0, life: o.life ?? 0.4, r: o.maxRadius ?? 3, op: o.opacity ?? 0.7 });
  }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      const k = it.t / it.life;
      if (k >= 1) { this.scene.remove(it.m); it.m.material.dispose(); this.items.splice(i, 1); continue; }
      const s = 0.2 + it.r * (1 - Math.pow(1 - k, 3));
      it.m.scale.setScalar(s);
      it.m.material.opacity = it.op * (1 - k);
    }
  }
}

/** Polyline trail that follows a point (e.g. gesture or projectile). */
export class Trail {
  constructor(scene, { length = 24, color = 0xffffff, opacity = 0.8, width = 1 } = {}) {
    this.len = length;
    this.pts = [];
    this.geo = new THREE.BufferGeometry();
    this.arr = new Float32Array(length * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.arr, 3));
    this.mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, linewidth: width, depthWrite: false });
    this.line = new THREE.Line(this.geo, this.mat);
    this.line.frustumCulled = false;
    scene.add(this.line);
  }
  push(p) {
    this.pts.unshift(p.clone());
    if (this.pts.length > this.len) this.pts.pop();
    this._sync();
  }
  clear() { this.pts.length = 0; this._sync(); }
  _sync() {
    for (let i = 0; i < this.pts.length; i++) { const p = this.pts[i]; this.arr[i * 3] = p.x; this.arr[i * 3 + 1] = p.y; this.arr[i * 3 + 2] = p.z; }
    this.geo.setDrawRange(0, this.pts.length);
    this.geo.attributes.position.needsUpdate = true;
  }
  dispose(scene) { scene.remove(this.line); this.geo.dispose(); this.mat.dispose(); }
}
