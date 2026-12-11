// Camera rigs: third-person orbit, angled top-down (iso), and duel lock-on.
import * as THREE from 'three';
import { rayBox } from './physics.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

class ShakeMixin {
  constructor() { this.trauma = 0; }
  shake(amount) { this.trauma = Math.min(1, this.trauma + amount); }
  _applyShake(cam, dt) {
    if (this.trauma <= 0) return;
    const s = this.trauma * this.trauma * 0.35;
    cam.position.x += (Math.random() * 2 - 1) * s;
    cam.position.y += (Math.random() * 2 - 1) * s;
    cam.position.z += (Math.random() * 2 - 1) * s;
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
  }
}

/**
 * Third-person over-the-shoulder orbit camera.
 *  .yaw .pitch (radians)  .distance  .shoulder (lateral offset)
 *  .look(dx, dy)  — add rotation (radians)
 *  .update(dt, targetPos)
 *  .flatForward() / .flatRight()  — planar move basis
 *  .aimDir()  — camera forward
 *  .aimPoint(world, maxDist) — world point under the crosshair
 */
export class ThirdPersonCam extends ShakeMixin {
  constructor(camera, engine, o = {}) {
    super();
    this.camera = camera; this.engine = engine;
    this.yaw = o.yaw ?? 0; this.pitch = o.pitch ?? -0.25;
    this.distance = o.distance ?? 5.5;
    this.shoulder = o.shoulder ?? 1.1;
    this.height = o.height ?? 1.6;
    this.minPitch = -1.3; this.maxPitch = 0.9;
    this.pivot = new THREE.Vector3();
    this._smoothPivot = null;
  }
  look(dx, dy) {
    this.yaw -= dx;
    this.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.pitch - dy));
  }
  aimDir(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  }
  flatForward(out = new THREE.Vector3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  flatRight(out = new THREE.Vector3()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  /** convert stick/WASD (x right, y forward) to world planar dir */
  moveDir(mv, out = new THREE.Vector3()) {
    const f = this.flatForward(_v), r = this.flatRight(_v2);
    return out.set(0, 0, 0).addScaledVector(f, mv.y).addScaledVector(r, mv.x);
  }
  update(dt, target) {
    if (!this._smoothPivot) this._smoothPivot = target.clone();
    this._smoothPivot.lerp(target, Math.min(1, dt * 18));
    this.pivot.copy(this._smoothPivot); this.pivot.y += this.height;
    const dir = this.aimDir(_v);
    const right = this.flatRight(_v2);
    const desired = new THREE.Vector3().copy(this.pivot).addScaledVector(right, this.shoulder).addScaledVector(dir, -this.distance);
    // collision: pull in if a box is between pivot and camera
    const from = this.pivot.clone().addScaledVector(right, this.shoulder * 0.5);
    const seg = desired.clone().sub(from); const len = seg.length(); seg.normalize();
    let tMin = len;
    for (const b of this.engine.boxes) {
      const t = rayBox(from, seg, b);
      if (t !== null && t < tMin) tMin = t;
    }
    const camPos = from.addScaledVector(seg, Math.max(0.3, tMin - 0.25));
    if (camPos.y < 0.3) camPos.y = 0.3;
    this.camera.position.copy(camPos);
    this.camera.lookAt(camPos.clone().add(dir));
    this._applyShake(this.camera, dt);
  }
  /** World point under screen centre via world.raycast (falls back to maxDist along aim). */
  aimPoint(world, maxDist = 60, filter) {
    const o = this.camera.position.clone();
    const d = this.aimDir();
    const hit = world.raycast(o, d, maxDist, { bodies: !!filter, filter });
    return hit ? hit.point : o.addScaledVector(d, maxDist);
  }
}

/**
 * Angled top-down camera that follows a target.
 *  .screenToPlane(ndcX, ndcY, planeY) — world point on horizontal plane
 *  .flatForward()/.flatRight() — screen-up / screen-right in world (planar)
 */
export class IsoCam extends ShakeMixin {
  constructor(camera, o = {}) {
    super();
    this.camera = camera;
    this.angle = o.angle ?? 0.95;     // pitch down from horizontal (radians)
    this.distance = o.distance ?? 24;
    this.yaw = o.yaw ?? 0;            // rotation around target (0 = looking toward -Z)
    this.focus = new THREE.Vector3();
    this.lead = new THREE.Vector3();
    this._ray = new THREE.Raycaster();
    camera.fov = o.fov ?? 45; camera.updateProjectionMatrix();
  }
  flatForward(out = new THREE.Vector3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  flatRight(out = new THREE.Vector3()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  moveDir(mv, out = new THREE.Vector3()) {
    return out.set(0, 0, 0).addScaledVector(this.flatForward(_v), mv.y).addScaledVector(this.flatRight(_v2), mv.x);
  }
  update(dt, target, lead = null) {
    const goal = _v.copy(target);
    if (lead) goal.addScaledVector(lead, 0.25);
    this.focus.lerp(goal, Math.min(1, dt * 6));
    const back = this.flatForward(_v2).multiplyScalar(-Math.cos(this.angle) * this.distance);
    this.camera.position.copy(this.focus).add(back); this.camera.position.y += Math.sin(this.angle) * this.distance;
    this.camera.lookAt(this.focus);
    this._applyShake(this.camera, dt);
  }
  screenToPlane(ndcX, ndcY, planeY = 0, out = new THREE.Vector3()) {
    this._ray.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const o = this._ray.ray.origin, d = this._ray.ray.direction;
    const t = (planeY - o.y) / (d.y || -1e-6);
    return out.copy(o).addScaledVector(d, Math.max(0, t));
  }
  worldToScreen(p, out = new THREE.Vector2()) {
    _v.copy(p).project(this.camera);
    return out.set(_v.x, _v.y);
  }
}

/**
 * Duel camera: sits behind the player, framing the player and a lock target.
 *  .target (Vector3 | null)  — lock-on point; if null behaves like a simple follow cam using .yaw
 *  .update(dt, playerPos)
 *  .flatForward()/.flatRight() — axes relative to the line player→target
 */
export class DuelCam extends ShakeMixin {
  constructor(camera, o = {}) {
    super();
    this.camera = camera;
    this.target = null;
    this.yaw = 0;
    this.distance = o.distance ?? 6.5;
    this.height = o.height ?? 3.0;
    this.side = o.side ?? 1.4;
    this._pos = null;
    this._look = new THREE.Vector3();
  }
  flatForward(out = new THREE.Vector3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  flatRight(out = new THREE.Vector3()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  moveDir(mv, out = new THREE.Vector3()) {
    return out.set(0, 0, 0).addScaledVector(this.flatForward(_v), mv.y).addScaledVector(this.flatRight(_v2), mv.x);
  }
  update(dt, playerPos) {
    if (this.target) {
      const dx = this.target.x - playerPos.x, dz = this.target.z - playerPos.z;
      const want = Math.atan2(-dx, -dz);
      let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 6);
    }
    const f = this.flatForward(_v), r = this.flatRight(_v2);
    const goal = new THREE.Vector3().copy(playerPos).addScaledVector(f, -this.distance).addScaledVector(r, this.side);
    goal.y += this.height;
    if (!this._pos) this._pos = goal.clone();
    this._pos.lerp(goal, Math.min(1, dt * 8));
    this.camera.position.copy(this._pos);
    const look = this.target ? new THREE.Vector3().lerpVectors(playerPos, this.target, 0.55) : playerPos.clone().addScaledVector(f, 6);
    look.y = playerPos.y + 1.2;
    this._look.lerp(look, Math.min(1, dt * 10));
    this.camera.lookAt(this._look);
    this._applyShake(this.camera, dt);
  }
}
