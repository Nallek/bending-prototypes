// Practice arena pieces for P3: turrets, ring course, and pooled visual props (launch pillars, craters, surf rocks).
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

/* ---------------- Turrets on the core pillars ---------------- */
export class Turrets {
  constructor(G) {
    this.G = G;
    this.enabled = true;
    this.period = 2.8;
    this.list = [];
    const R = G.engine.arenaRadius * 0.62;
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x4a4f5a, roughness: 0.6, metalness: 0.3 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x2b2e35, roughness: 0.5, metalness: 0.5 });
    [0, 2, 4].forEach((i, k) => {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      const g = new THREE.Group();
      g.position.set(x, 6, z);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.4, 10), baseMat);
      base.position.y = 0.2; base.castShadow = true;
      const yawG = new THREE.Group(); yawG.position.y = 0.95;
      const headMat = new THREE.MeshStandardMaterial({ color: 0x55304f, roughness: 0.4, emissive: 0xff2fd8, emissiveIntensity: 0.2 });
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), headMat); head.castShadow = true;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.9, 8), barrelMat);
      barrel.rotation.x = Math.PI / 2; barrel.position.z = 0.6; barrel.castShadow = true;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff6af0 }));
      eye.position.set(0, 0, 1.06);
      const pitchG = new THREE.Group(); pitchG.add(head, barrel, eye);
      yawG.add(pitchG);
      g.add(base, yawG);
      G.scene.add(g);
      this.list.push({ group: g, yawG, pitchG, headMat, eye, pos: new THREE.Vector3(x, 6.95, z), t: 1.5 + k * 0.9, down: 0 });
    });
  }

  /** target: world point to shoot at; spawn(muzzlePos, dir) creates a projectile */
  update(dt, target, spawn) {
    for (const tu of this.list) {
      _a.subVectors(target, tu.pos);
      const yaw = Math.atan2(_a.x, _a.z);
      const pitch = -Math.atan2(_a.y, Math.hypot(_a.x, _a.z));
      if (tu.down > 0) {
        tu.down -= dt;
        tu.pitchG.rotation.x += (0.9 - tu.pitchG.rotation.x) * Math.min(1, dt * 6);
        tu.headMat.emissiveIntensity = 0;
        tu.headMat.color.setHex(0x333333);
        tu.eye.material.color.setHex(0x222222);
        if (Math.random() < dt * 8) this.G.fx.emit({ pos: tu.pos, vel: _b.set((Math.random() - .5) * 3, 3, (Math.random() - .5) * 3), color: 0xffaa44, size: 0.25, life: 0.5, gravity: -9 });
        if (tu.down <= 0) { tu.headMat.color.setHex(0x55304f); tu.eye.material.color.setHex(0xff6af0); tu.t = 1.5; }
        continue;
      }
      tu.yawG.rotation.y += Math.atan2(Math.sin(yaw - tu.yawG.rotation.y), Math.cos(yaw - tu.yawG.rotation.y)) * Math.min(1, dt * 5);
      tu.pitchG.rotation.x += (pitch - tu.pitchG.rotation.x) * Math.min(1, dt * 5);
      if (!this.enabled || _a.length() > 46) { tu.headMat.emissiveIntensity = 0.05; continue; }
      tu.t -= dt;
      const charge = 1 - Math.min(1, Math.max(0, tu.t / 0.7));
      tu.headMat.emissiveIntensity = 0.2 + charge * 1.6;
      tu.eye.scale.setScalar(1 + charge * 0.8);
      if (tu.t <= 0) {
        tu.t = this.period;
        // muzzle in world space
        tu.eye.getWorldPosition(_b);
        _c.subVectors(target, _b).normalize();
        spawn(_b, _c, tu);
      }
    }
  }

  hitTest(p, r) {
    for (const tu of this.list) if (tu.down <= 0 && tu.pos.distanceTo(p) < 0.85 + r) return tu;
    return null;
  }
}

/* ---------------- Floating ring course ---------------- */
const RING_DEFS = [
  // x, y, z, yaw
  [7, 5.2, 0, 0.4], [-12, 8, -18, 0.6], [14, 10, -16, -0.5], [22, 13, 4, 1.4],
  [-4, 15, 18, 0.2], [-25, 11, 0, 1.57], [4, 19, -28, 0.1],
];
export class RingCourse {
  constructor(G) {
    this.G = G;
    this.rings = [];
    this.startT = -1; this.best = null; this.doneT = -1; this.lastTime = 0;
    const geo = new THREE.TorusGeometry(1.7, 0.13, 10, 48);
    const beamGeo = new THREE.CylinderGeometry(0.04, 0.04, 1, 6); beamGeo.translate(0, 0.5, 0);
    for (const [x, y, z, yaw] of RING_DEFS) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffd23a, emissive: 0xffa000, emissiveIntensity: 0.8, roughness: 0.4, transparent: true, opacity: 1 });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.y = yaw;
      const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.18, depthWrite: false }));
      beam.position.set(x, 0, z); beam.scale.y = y - 1.7;
      this.G.scene.add(m, beam);
      this.rings.push({ m, mat, beam, c: new THREE.Vector3(x, y, z), n: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), got: false });
    }
  }
  get count() { return this.rings.filter(r => r.got).length; }
  reset() {
    for (const r of this.rings) { r.got = false; r.mat.color.setHex(0xffd23a); r.mat.emissive.setHex(0xffa000); r.mat.opacity = 1; r.beam.material.opacity = 0.18; }
    this.startT = -1; this.doneT = -1;
  }
  /** returns 'ring' | 'done' | null */
  update(dt, prev, cur, time) {
    this.lastTime = time;
    let ev = null;
    for (const r of this.rings) {
      r.m.rotation.z += dt * (r.got ? 0.2 : 0.8);
      if (!r.got) r.mat.emissiveIntensity = 0.7 + Math.sin(time * 4) * 0.25;
      if (r.got || this.doneT >= 0) continue;
      const s0 = _a.subVectors(prev, r.c).dot(r.n), s1 = _b.subVectors(cur, r.c).dot(r.n);
      if (s0 * s1 > 0 || s0 === s1) continue;
      const t = s0 / (s0 - s1);
      _c.lerpVectors(prev, cur, t);
      if (_c.distanceTo(r.c) < 2.15) {
        r.got = true;
        r.mat.color.setHex(0x66ff99); r.mat.emissive.setHex(0x118833); r.mat.opacity = 0.35; r.beam.material.opacity = 0.04;
        if (this.startT < 0) this.startT = time;
        ev = 'ring';
        if (this.rings.every(q => q.got)) {
          this.doneT = time;
          const el = time - this.startT;
          if (this.best === null || el < this.best) this.best = el;
          ev = 'done';
        }
      }
    }
    if (this.doneT >= 0 && time - this.doneT > 4) this.reset();
    return ev;
  }
  elapsed() {
    if (this.startT < 0) return 0;
    return (this.doneT >= 0 ? this.doneT : this.lastTime) - this.startT;
  }
}
export function fmtTime(s) {
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(2)}`;
}

/* ---------------- Pooled launch pillars ---------------- */
export class Pillars {
  constructor(scene) {
    const geo = new THREE.CylinderGeometry(0.7, 0.95, 1, 6); geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x9a7f5e, roughness: 0.95, flatShading: true });
    this.items = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(geo, mat); m.visible = false; m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      this.items.push({ m, t: 9, h: 1 });
    }
    this.i = 0;
  }
  spawn(x, y, z, h) {
    const it = this.items[this.i++ % this.items.length];
    it.t = 0; it.h = h; it.m.position.set(x, y - 0.05, z); it.m.rotation.y = this.i * 0.7; it.m.visible = true;
  }
  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.t += dt;
      let s;
      if (it.t < 0.07) s = it.t / 0.07;
      else if (it.t < 0.45) s = 1;
      else s = 1 - (it.t - 0.45) / 0.8;
      if (s <= 0) { it.m.visible = false; continue; }
      it.m.scale.set(1, Math.max(0.001, s * it.h), 1);
    }
  }
}

/* ---------------- Pooled ground craters (ripped-out earth) ---------------- */
export class Craters {
  constructor(scene) {
    const geo = new THREE.CircleGeometry(0.75, 10);
    this.items = [];
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x2a2018, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2;
      scene.add(m);
      this.items.push({ m, t: 99 });
    }
    this.i = 0;
  }
  spawn(p, normal, scale = 1) {
    const it = this.items[this.i++ % this.items.length];
    it.t = 0; it.m.visible = true; it.m.scale.setScalar(scale);
    it.m.position.copy(p).addScaledVector(normal, 0.03);
    it.m.quaternion.setFromUnitVectors(_a.set(0, 0, 1), normal);
  }
  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.t += dt;
      const op = it.t < 5 ? 0.6 : 0.6 * (1 - (it.t - 5) / 2);
      if (op <= 0) { it.m.visible = false; continue; }
      it.m.material.opacity = op;
    }
  }
}

/* ---------------- Surf crest rocks (pure visual) ---------------- */
export class SurfRocks {
  constructor(scene, geo, mat) {
    this.items = [];
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(geo, mat); m.visible = false; m.castShadow = true;
      scene.add(m);
      this.items.push({ m, t: 9, y: 0 });
    }
    this.i = 0;
  }
  spawn(x, y, z, s = 1) {
    const it = this.items[this.i++ % this.items.length];
    it.t = 0; it.y = y; it.m.position.set(x, y - 0.4, z); it.m.visible = true;
    it.m.rotation.set(this.i * 1.1, this.i * 0.7, 0); it.m.scale.setScalar(s);
  }
  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.t += dt;
      const k = it.t / 0.55;
      if (k >= 1) { it.m.visible = false; continue; }
      it.m.position.y = it.y - 0.45 + Math.sin(k * Math.PI) * 0.75;
    }
  }
}
