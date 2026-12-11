// Lightweight sphere physics: ground plane, circular arena wall, static AABBs, sphere-sphere contacts.
import * as THREE from 'three';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();

let _bodyId = 0;
export class Body {
  constructor(o = {}) {
    this.id = ++_bodyId;
    this.pos = o.pos ? o.pos.clone() : new THREE.Vector3();
    this.vel = o.vel ? o.vel.clone() : new THREE.Vector3();
    this.force = new THREE.Vector3();      // accumulated per step, cleared after integrate (units: acceleration * mass)
    this.radius = o.radius ?? 0.5;
    this.mass = o.mass ?? 1;
    this.restitution = o.restitution ?? 0.25;
    this.friction = o.friction ?? 0.5;     // ground friction coefficient-ish (velocity damping on contact)
    this.drag = o.drag ?? 0.02;            // linear air drag per second
    this.gravityScale = o.gravityScale ?? 1;
    this.collideBodies = o.collideBodies ?? true;
    this.collideStatic = o.collideStatic ?? true;
    this.group = o.group ?? 0;             // bodies in the same non-zero group don't collide with each other
    this.kinematic = !!o.kinematic;        // kinematic bodies are moved by you; they push others but aren't pushed
    this.alive = true;
    this.grounded = false;
    this.age = 0;
    this.life = o.life ?? Infinity;        // auto-removed after this many seconds
    this.mesh = o.mesh || null;            // optional: world syncs mesh.position each step
    this.userData = o.userData || {};
  }
  applyImpulse(j) { if (!this.kinematic) this.vel.addScaledVector(j, 1 / this.mass); }
  applyForce(f) { this.force.add(f); }
  get speed() { return this.vel.length(); }
}

export class World {
  /**
   * @param {object} o  gravity (neg number), arenaRadius, boxes (array of {min,max}), substeps
   */
  constructor(o = {}) {
    this.gravity = o.gravity ?? -22;
    this.arenaRadius = o.arenaRadius ?? 40;
    this.boxes = o.boxes || [];
    this.substeps = o.substeps ?? 2;
    this.bodies = [];
    this.cell = 2.0;
    this._grid = new Map();
    this.contactListeners = [];  // fn(a, b, impactSpeed, normal)
    this.staticListeners = [];   // fn(body, impactSpeed, normal, kind: 'ground'|'box'|'wall')
    this.removeListeners = [];   // fn(body)
  }
  add(b) { this.bodies.push(b); return b; }
  remove(b) { b.alive = false; }
  onContact(fn) { this.contactListeners.push(fn); }
  onStatic(fn) { this.staticListeners.push(fn); }
  onRemove(fn) { this.removeListeners.push(fn); }

  queryRadius(p, r, out = []) {
    out.length = 0;
    for (const b of this.bodies) {
      if (!b.alive) continue;
      const rr = r + b.radius;
      if (b.pos.distanceToSquared(p) <= rr * rr) out.push(b);
    }
    return out;
  }

  step(dt) {
    const h = dt / this.substeps;
    for (let s = 0; s < this.substeps; s++) this._substep(h);
    // cleanup
    let w = 0;
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      b.age += dt;
      if (b.age > b.life) b.alive = false;
      if (b.alive) { this.bodies[w++] = b; if (b.mesh) b.mesh.position.copy(b.pos); }
      else for (const fn of this.removeListeners) fn(b);
    }
    this.bodies.length = w;
    for (const b of this.bodies) b.force.set(0, 0, 0);
  }

  _substep(h) {
    const g = this.gravity;
    for (const b of this.bodies) {
      if (!b.alive || b.kinematic) continue;
      b.vel.y += g * b.gravityScale * h;
      b.vel.addScaledVector(b.force, h / b.mass);
      const d = Math.max(0, 1 - b.drag * h);
      b.vel.multiplyScalar(d);
      b.pos.addScaledVector(b.vel, h);
      b.grounded = false;
    }
    this._collideStatic();
    this._collideBodies();
  }

  _fireStatic(b, speed, normal, kind) {
    if (speed > 0.5) for (const fn of this.staticListeners) fn(b, speed, normal, kind);
  }

  _collideStatic() {
    const R = this.arenaRadius;
    for (const b of this.bodies) {
      if (!b.alive || !b.collideStatic) continue;
      // ground
      if (b.pos.y < b.radius) {
        b.pos.y = b.radius;
        if (b.vel.y < 0) {
          const imp = -b.vel.y;
          b.vel.y = imp > 1.5 ? imp * b.restitution : 0;
          const f = Math.max(0, 1 - b.friction * 0.15);
          b.vel.x *= f; b.vel.z *= f;
          _n.set(0, 1, 0);
          this._fireStatic(b, imp, _n, 'ground');
        }
        b.grounded = true;
      }
      // arena wall
      const rxz = Math.hypot(b.pos.x, b.pos.z);
      if (rxz > R - b.radius) {
        const nx = -b.pos.x / rxz, nz = -b.pos.z / rxz;
        b.pos.x = -nx * (R - b.radius); b.pos.z = -nz * (R - b.radius);
        const vn = b.vel.x * nx + b.vel.z * nz;
        if (vn < 0) {
          b.vel.x -= (1 + b.restitution) * vn * nx; b.vel.z -= (1 + b.restitution) * vn * nz;
          _n.set(nx, 0, nz);
          this._fireStatic(b, -vn, _n, 'wall');
        }
      }
      // boxes
      for (const box of this.boxes) this._sphereBox(b, box);
    }
  }

  _sphereBox(b, box) {
    const p = b.pos, r = b.radius;
    const cx = Math.max(box.min.x, Math.min(p.x, box.max.x));
    const cy = Math.max(box.min.y, Math.min(p.y, box.max.y));
    const cz = Math.max(box.min.z, Math.min(p.z, box.max.z));
    let dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
    let d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > r * r) return;
    let pen;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      _n.set(dx / d, dy / d, dz / d);
      pen = r - d;
    } else {
      // centre inside box: push out along least-penetration axis
      const px1 = p.x - box.min.x, px2 = box.max.x - p.x;
      const py1 = p.y - box.min.y, py2 = box.max.y - p.y;
      const pz1 = p.z - box.min.z, pz2 = box.max.z - p.z;
      const m = Math.min(px1, px2, py1, py2, pz1, pz2);
      if (m === px1) _n.set(-1, 0, 0); else if (m === px2) _n.set(1, 0, 0);
      else if (m === py1) _n.set(0, -1, 0); else if (m === py2) _n.set(0, 1, 0);
      else if (m === pz1) _n.set(0, 0, -1); else _n.set(0, 0, 1);
      pen = m + r;
    }
    p.addScaledVector(_n, pen);
    const vn = b.vel.dot(_n);
    if (vn < 0) {
      b.vel.addScaledVector(_n, -(1 + b.restitution) * vn);
      if (_n.y > 0.7) {
        b.grounded = true;
        const f = Math.max(0, 1 - b.friction * 0.15);
        b.vel.x *= f; b.vel.z *= f;
        if (-vn < 1.5) b.vel.y = Math.max(0, b.vel.y);
      }
      this._fireStatic(b, -vn, _n, 'box');
    }
  }

  _collideBodies() {
    const cell = this.cell, grid = this._grid;
    grid.clear();
    const key = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791));
    for (const b of this.bodies) {
      if (!b.alive || !b.collideBodies) continue;
      const k = key(Math.floor(b.pos.x / cell), Math.floor(b.pos.y / cell), Math.floor(b.pos.z / cell));
      let arr = grid.get(k); if (!arr) { arr = []; grid.set(k, arr); }
      arr.push(b);
    }
    for (const a of this.bodies) {
      if (!a.alive || !a.collideBodies) continue;
      const ix = Math.floor(a.pos.x / cell), iy = Math.floor(a.pos.y / cell), iz = Math.floor(a.pos.z / cell);
      const span = Math.ceil(a.radius * 2 / cell);
      for (let x = ix - span; x <= ix + span; x++)
        for (let y = iy - span; y <= iy + span; y++)
          for (let z = iz - span; z <= iz + span; z++) {
            const arr = grid.get(key(x, y, z)); if (!arr) continue;
            for (const b of arr) {
              if (b.id <= a.id || !b.alive) continue;
              if (a.group !== 0 && a.group === b.group) continue;
              this._resolvePair(a, b);
            }
          }
    }
  }

  _resolvePair(a, b) {
    _v.subVectors(b.pos, a.pos);
    const rr = a.radius + b.radius;
    const d2 = _v.lengthSq();
    if (d2 >= rr * rr || d2 < 1e-10) return;
    const d = Math.sqrt(d2);
    _n.copy(_v).multiplyScalar(1 / d);
    const pen = rr - d;
    const ia = a.kinematic ? 0 : 1 / a.mass, ib = b.kinematic ? 0 : 1 / b.mass;
    const sum = ia + ib; if (sum === 0) return;
    a.pos.addScaledVector(_n, -pen * ia / sum);
    b.pos.addScaledVector(_n, pen * ib / sum);
    const rv = (b.vel.x - a.vel.x) * _n.x + (b.vel.y - a.vel.y) * _n.y + (b.vel.z - a.vel.z) * _n.z;
    if (rv < 0) {
      const e = Math.min(a.restitution, b.restitution);
      const j = -(1 + e) * rv / sum;
      a.vel.addScaledVector(_n, -j * ia);
      b.vel.addScaledVector(_n, j * ib);
      if (-rv > 1) for (const fn of this.contactListeners) fn(a, b, -rv, _n);
    }
  }

  /** Raycast against ground, boxes and spheres. Returns {point, normal, distance, body|null, box|null} or null */
  raycast(origin, dir, maxDist = 100, { bodies = true, filter = null } = {}) {
    let best = maxDist, hit = null;
    // ground plane
    if (dir.y < -1e-6) {
      const t = -origin.y / dir.y;
      if (t > 0 && t < best) { best = t; hit = { normal: new THREE.Vector3(0, 1, 0), body: null, box: null }; }
    }
    for (const box of this.boxes) {
      const t = rayBox(origin, dir, box);
      if (t !== null && t > 0 && t < best) { best = t; hit = { normal: null, body: null, box }; }
    }
    if (bodies) {
      for (const b of this.bodies) {
        if (!b.alive || (filter && !filter(b))) continue;
        _v.subVectors(b.pos, origin);
        const tc = _v.dot(dir);
        if (tc < 0) continue;
        const d2 = _v.lengthSq() - tc * tc;
        const r2 = b.radius * b.radius;
        if (d2 > r2) continue;
        const t = tc - Math.sqrt(r2 - d2);
        if (t > 0 && t < best) { best = t; hit = { normal: null, body: b, box: null }; }
      }
    }
    if (!hit) return null;
    hit.distance = best;
    hit.point = origin.clone().addScaledVector(dir, best);
    if (!hit.normal) {
      if (hit.body) hit.normal = hit.point.clone().sub(hit.body.pos).normalize();
      else hit.normal = boxNormal(hit.point, hit.box);
    }
    return hit;
  }
}

export function rayBox(o, d, box) {
  let tmin = -Infinity, tmax = Infinity;
  for (const ax of ['x', 'y', 'z']) {
    if (Math.abs(d[ax]) < 1e-9) {
      if (o[ax] < box.min[ax] || o[ax] > box.max[ax]) return null;
    } else {
      let t1 = (box.min[ax] - o[ax]) / d[ax], t2 = (box.max[ax] - o[ax]) / d[ax];
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin >= 0 ? tmin : (tmax >= 0 ? 0 : null);
}

function boxNormal(p, box) {
  const e = 0.01;
  if (Math.abs(p.x - box.min.x) < e) return new THREE.Vector3(-1, 0, 0);
  if (Math.abs(p.x - box.max.x) < e) return new THREE.Vector3(1, 0, 0);
  if (Math.abs(p.y - box.min.y) < e) return new THREE.Vector3(0, -1, 0);
  if (Math.abs(p.y - box.max.y) < e) return new THREE.Vector3(0, 1, 0);
  if (Math.abs(p.z - box.min.z) < e) return new THREE.Vector3(0, 0, -1);
  return new THREE.Vector3(0, 0, 1);
}

/** Simple PD "spring to target" helper: returns acceleration pulling pos/vel toward target. */
export function springAccel(pos, vel, target, stiffness = 60, damping = 12, out = new THREE.Vector3()) {
  out.subVectors(target, pos).multiplyScalar(stiffness).addScaledVector(vel, -damping);
  return out;
}
