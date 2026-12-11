// Local visual helpers for Sculpt & Fling: rock geometry, crack decals, tether, hand reticle, landing markers.
import * as THREE from 'three';

function hash3(x, y, z, k) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + k * 4.137) * 43758.5453;
  return s - Math.floor(s);
}

/** A few lumpy unit-radius rock geometries (flat shaded look). */
export function makeRockGeos(n = 5) {
  const geos = [];
  for (let k = 0; k < n; k++) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const s = 0.8 + 0.34 * hash3(x, y, z, k);
      p.setXYZ(i, x * s * 1.08, y * s * 0.88, z * s * 1.0);
    }
    g.computeVertexNormals();
    geos.push(g);
  }
  return geos;
}

/** Elongated ice crystal (unit length along +Z). */
export function makeIceGeo() {
  const g = new THREE.OctahedronGeometry(1, 0);
  g.scale(0.55, 0.55, 1.55);
  return g;
}

function makeCrackTexture() {
  const s = 256, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.3);
  grd.addColorStop(0, 'rgba(18,12,7,0.97)');
  grd.addColorStop(0.65, 'rgba(32,22,13,0.85)');
  grd.addColorStop(1, 'rgba(40,30,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(22,15,9,0.9)'; g.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    let a = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
    let x = s / 2, y = s / 2, w = 6;
    for (let j = 0; j < 6; j++) {
      a += (Math.random() - 0.5) * 0.8;
      const len = s * 0.075 * (0.6 + Math.random() * 0.7);
      const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
      g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      if (Math.random() < 0.35) { // branch
        const b = a + (Math.random() < 0.5 ? 0.8 : -0.8);
        g.lineWidth = w * 0.5; g.beginPath(); g.moveTo(nx, ny); g.lineTo(nx + Math.cos(b) * len * 0.7, ny + Math.sin(b) * len * 0.7); g.stroke();
      }
      x = nx; y = ny; w *= 0.7;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Crack / hole decals on surfaces, fade out after a while. */
export class Decals {
  constructor(scene, max = 24) {
    this.scene = scene; this.max = max; this.items = [];
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.tex = makeCrackTexture();
  }
  spawn(pos, normal, size, life = 9) {
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 1 });
    const m = new THREE.Mesh(this.geo, mat);
    m.position.copy(pos).addScaledVector(normal, 0.02);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    m.rotateZ(Math.random() * Math.PI * 2);
    m.scale.setScalar(size);
    m.renderOrder = 2;
    this.scene.add(m);
    const it = { m, t: 0, life, size, grow: 0 };
    this.items.push(it);
    while (this.items.length > this.max) this._kill(0);
    return it;
  }
  _kill(i) { const it = this.items[i]; this.scene.remove(it.m); it.m.material.dispose(); this.items.splice(i, 1); }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      if (it.t > it.life) { this._kill(i); continue; }
      const k = it.t / it.life;
      it.m.material.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    }
  }
}

/** Glowing tether from the hand to the held mass (bezier with slight sag). */
export class Tether {
  constructor(scene, n = 18) {
    this.n = n;
    this.arr = new Float32Array(n * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.arr, 3));
    this.mat = new THREE.LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    this.line = new THREE.Line(this.geo, this.mat);
    this.line.frustumCulled = false; this.line.visible = false; this.line.renderOrder = 15;
    scene.add(this.line);
    this._c = new THREE.Vector3();
  }
  set(a, b, sag, color, opacity) {
    this.line.visible = true;
    this.mat.color.set(color); this.mat.opacity = opacity;
    const c = this._c.lerpVectors(a, b, 0.5); c.y -= sag;
    for (let i = 0; i < this.n; i++) {
      const t = i / (this.n - 1), u = 1 - t;
      this.arr[i * 3] = u * u * a.x + 2 * u * t * c.x + t * t * b.x;
      this.arr[i * 3 + 1] = u * u * a.y + 2 * u * t * c.y + t * t * b.y;
      this.arr[i * 3 + 2] = u * u * a.z + 2 * u * t * c.z + t * t * b.z;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
  /** point along the current curve */
  at(t, out) {
    const i = Math.min(this.n - 1, Math.floor(t * (this.n - 1)));
    return out.set(this.arr[i * 3], this.arr[i * 3 + 1], this.arr[i * 3 + 2]);
  }
  hide() { this.line.visible = false; }
}

/** Hand-target reticle (camera-facing glowing ring). */
export class Reticle {
  constructor(scene) {
    this.g = new THREE.Group();
    const mk = (geo, op) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.ring = mk(new THREE.RingGeometry(0.17, 0.23, 32), 0.85);
    this.dot = mk(new THREE.CircleGeometry(0.05, 12), 0.9);
    this.halo = mk(new THREE.RingGeometry(0.23, 0.42, 32), 0.18);
    this.g.add(this.ring, this.dot, this.halo);
    this.g.renderOrder = 30;
    for (const m of this.g.children) m.renderOrder = 30;
    this.g.visible = false;
    scene.add(this.g);
  }
  set(pos, camera, color, scale, t) {
    this.g.visible = true;
    this.g.position.copy(pos);
    this.g.quaternion.copy(camera.quaternion);
    this.g.scale.setScalar(scale);
    for (const m of this.g.children) m.material.color.set(color);
    this.ring.rotation.z = t * 2;
    this.halo.material.opacity = 0.12 + 0.08 * Math.sin(t * 8);
  }
  hide() { this.g.visible = false; }
}

/** Landing-spot marker for incoming turret boulders (shrinks as impact nears). */
export class Markers {
  constructor(scene) {
    this.scene = scene; this.items = [];
    this.geo = new THREE.RingGeometry(0.8, 1, 40);
    this.geo.rotateX(-Math.PI / 2);
  }
  spawn(pos, eta) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(this.geo, mat);
    m.position.set(pos.x, 0.05, pos.z);
    this.scene.add(m);
    const it = { m, t: 0, eta: Math.max(0.3, eta), dead: false };
    this.items.push(it);
    return it;
  }
  kill(it) { if (it) it.dead = true; }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      if (it.dead || it.t > it.eta + 0.6) { this.scene.remove(it.m); it.m.material.dispose(); this.items.splice(i, 1); continue; }
      const k = Math.min(1, it.t / it.eta);
      it.m.scale.setScalar(2.4 - 1.6 * k);
      it.m.material.opacity = 0.25 + 0.5 * k * (0.7 + 0.3 * Math.sin(it.t * 20));
    }
  }
}
