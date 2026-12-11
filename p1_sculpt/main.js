// Prototype 1 — "Sculpt & Fling": direct mouse-vector physics bending.
// Nothing is a canned attack: you grasp mass (rock, ripped ground, water), it springs toward a hand target
// that your mouse / right stick moves, and on release it keeps its exact velocity.
import * as THREE from 'three';
import { bootstrap } from '../core/game.js';
import { Player } from '../core/actors.js';
import { ThirdPersonCam } from '../core/cameras.js';
import { Body } from '../core/physics.js';
import { PAD } from '../core/input.js';
import { makeRockGeos, makeIceGeo, Decals, Tether, Reticle, Markers } from './fxlib.js';
import { WaterSystem } from './water.js';
import { Turret } from './turret.js';

/* ------------------------------------------------------------------ tuning */
const T = {
  lookSens: 0.0022,
  graspLook: 0.12,       // camera look multiplier while grasping (mouse clutch)
  handSens: 0.0048,      // rad / px of hand azimuth & elevation
  azMax: 1.75,           // ~100deg either side, beyond that the swing drags the camera round
  elMin: -0.62, elMax: 2.25,
  rMin: 2.2, rMax: 12, rDefault: 3.6,
  padAnchorEl: 0.32, padReachAz: 1.7, padReachUp: 1.75, padReachDown: 0.95,
  force: 2600,           // grip force: max accel = force / mass  (heavy chunks lag and swing)
  aCap: 650, aFloor: 26,
  k: 150, zeta: 0.58,
  maxHeldSpeed: 62,
  density: 38,           // mass = density * r^3
  ripMinR: 0.42, ripMaxR: 1.15, ripChargeTime: 1.1, ripAuto: 1.9,
  graspRange: 34,
  slamSpeed: 9,
  shatterSpread: 6.5,
  maxRocks: 46,
};

/* ------------------------------------------------------------------ bootstrap */
const G = bootstrap({
  title: 'P1 · Sculpt & Fling',
  tagline: 'Your mouse IS the force. Grab mass, swing it, let go — momentum does the rest.',
  pointerLock: true, crosshair: true,
  dummies: {
    hp: 200,
    positions: [
      new THREE.Vector3(0, 0, -10), new THREE.Vector3(-7, 0, -14), new THREE.Vector3(7, 0, -14),
      new THREE.Vector3(-14, 0, -4), new THREE.Vector3(15, 0, -6), new THREE.Vector3(-3, 0, -22),
    ],
  },
  concept: `<ul>
    <li><b>Hold LMB</b> on a rock to grasp it — or on bare ground to <b>rip a chunk out</b>. Hold still longer = bigger chunk; <b>flick up</b> = it erupts.</li>
    <li>While grasping, the <b>mouse stops looking and moves your hand</b> (glowing reticle). The mass chases it on a spring — heavy chunks lag and swing.</li>
    <li><b>Release = let go.</b> The mass keeps its exact velocity, like a sling. Wind up, whip, release at the right instant. Overhand: drag up, snap down. Sidearm: sweep across.</li>
    <li>Held mass is a physical <b>shield</b>; slam it into the ground for a shockwave; <b>RMB</b> tap shatters (shotgun), hold compresses (denser, harder).</li>
    <li><b>Tab</b> = Water: draw a blob from a pool — it trails behind your hand and <b>whips</b>. RMB freezes it into an ice spear.</li>
    <li>The far turret lobs boulders: grasp one in flight to <b>catch</b> it and send it back. Gamepad: RT grasp, right stick = hand position.</li>
  </ul>`,
  kbm: [
    ['WASD', 'move'], ['Space', 'jump'], ['Shift', 'sprint'],
    ['Mouse', 'look (not grasping)'],
    ['Hold LMB', 'grasp rock / rip ground / draw water'],
    ['Mouse', '(grasping) move hand → swing the mass'],
    ['Release LMB', 'let go — keeps its momentum'],
    ['Wheel', '(grasping) pull in / push out'],
    ['RMB', 'earth: tap shatter · hold compress'],
    ['RMB', 'water: freeze → ice · re-grab puddles'],
    ['Tab', 'switch Earth / Water'],
    ['T', 'turret on/off'], ['R', 'recenter hand / camera'],
  ],
  pad: [
    ['LS', 'move'], ['RS', 'look (not grasping)'],
    ['Hold RT', 'grasp — pressure = grip stiffness'],
    ['RS', '(grasping) hand POSITION → flick to swing'],
    ['Release RT', 'let go — keeps its momentum'],
    ['LB / RB', 'pull hand closer / push farther'],
    ['LT', 'earth: tap shatter · hold compress'],
    ['LT', 'water: freeze · re-grab puddles'],
    ['Y', 'switch Earth / Water'],
    ['A', 'jump'], ['B', 'sprint (hold) · dodge (tap)'],
    ['D↑', 'turret on/off'], ['R3', 'recenter'],
  ],
});
window.__G = G;
const { world, input: I, scene } = G;
const V3 = THREE.Vector3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ------------------------------------------------------------------ actors */
const player = new Player(G.engine, world, { color: 0x4f8a3a, pos: new V3(0, 0.45, 8) });
player.yaw = player.targetYaw = 0;
const cam = new ThirdPersonCam(G.camera, G.engine, { distance: 5.5, shoulder: 1.1, pitch: -0.22 });
const decals = new Decals(scene);
const tether = new Tether(scene);
const reticle = new Reticle(scene);
const markers = new Markers(scene);
const water = new WaterSystem(G, [
  { pos: new V3(-7, 0, 3), radius: 2.6 },
  { pos: new V3(8, 0, 11), radius: 2.6 },
]);
G.dummies.list[5].mover = { origin: G.dummies.list[5].home.clone(), axis: new V3(1, 0, 0), amp: 7, speed: 0.7 };

/* ------------------------------------------------------------------ rocks */
const rockGeos = makeRockGeos(6);
const iceGeo = makeIceGeo();
const rockMats = [0x7a6a55, 0x6e604e, 0x857563, 0x75695a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }));
const slabMat = new THREE.MeshStandardMaterial({ color: 0x74695a, roughness: 1, flatShading: true });
const turretMat = new THREE.MeshStandardMaterial({ color: 0x5c4c3e, roughness: 0.9, flatShading: true, emissive: 0x3a0e00, emissiveIntensity: 0.6 });
const iceMat = new THREE.MeshStandardMaterial({ color: 0xc4ecff, roughness: 0.08, metalness: 0.1, emissive: 0x3a86b8, emissiveIntensity: 0.45, transparent: true, opacity: 0.88, flatShading: true });
const rocks = [];   // rock + ice bodies

let time = 0;
function makeRock(pos, vel, r, o = {}) {
  let n = 0; for (const b of rocks) if (b.alive) n++;
  if (n >= T.maxRocks) { const old = rocks.find(b => b.alive && !b.userData.held && !b.userData.hostile); if (old) old.alive = false; }
  const ice = o.kind === 'ice';
  const mesh = new THREE.Mesh(ice ? iceGeo : rockGeos[(Math.random() * rockGeos.length) | 0], o.mat || (ice ? iceMat : rockMats[(Math.random() * rockMats.length) | 0]));
  mesh.scale.setScalar(r); mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
  mesh.position.copy(pos);
  scene.add(mesh);
  const b = world.add(new Body({
    pos, vel: vel || new V3(), radius: r, mass: o.mass ?? T.density * r * r * r * (o.density ?? 1),
    restitution: ice ? 0.1 : 0.22, friction: 1.4, drag: 0.03, mesh, life: o.life ?? Infinity,
    userData: {
      kind: ice ? 'ice' : 'rock', owner: o.owner ?? null, hostile: !!o.hostile, held: false, compress: 0, baseR: r,
      dense: !!o.dense || ice, fxT: 0, slamT: 0, turretT: 0, marker: null, wasTurret: !!o.hostile, emerging: 0, ownMat: null,
    },
  }));
  rocks.push(b);
  return b;
}
world.onRemove(b => {
  if (b.mesh) scene.remove(b.mesh);
  const u = b.userData;
  if (u.kind === 'rock' || u.kind === 'ice') {
    const i = rocks.indexOf(b); if (i >= 0) rocks.splice(i, 1);
    if (u.marker) markers.kill(u.marker);
    if (S.grasp && S.grasp.type === 'mass' && S.grasp.body === b) S.grasp = null;
  }
});
// starting boulders lying around
[[-3, 4, 0.5], [3.4, 3.2, 0.62], [-4.6, 9, 0.8], [4.5, 6.5, 0.45], [0.5, 1.5, 0.7], [-2.2, -3.5, 0.9], [2.8, -4.5, 0.55], [-1, 12, 1.0]]
  .forEach(([x, z, r]) => makeRock(new V3(x, r, z), null, r));

/* ------------------------------------------------------------------ turret */
const turret = new Turret(G, new V3(7, 0, -31), {
  interval: 4.6,
  onFire(muzzle, vel, target, eta) {
    const b = makeRock(muzzle, vel, 0.6, { hostile: true, owner: 'turret', life: 18, mat: turretMat });
    b.userData.marker = markers.spawn(target, eta);
  },
});

/* ------------------------------------------------------------------ state */
const S = {
  element: 'earth',
  grasp: null,            // {type:'charge'|'mass'|'water', ...}
  az: 0, el: 0.2, r: T.rDefault, rTarget: T.rDefault,
  hand: new V3(), handPrev: new V3(), handVel: new V3(), elRate: 0,
  lastThrow: 0, bestThrow: 0, bestHit: 0, hitsTaken: 0, blocks: 0, catches: 0, returns: 0,
  rmbT: -1, rmbUsed: false, prevRt: 0, dodgeCd: 0, fovKick: 0, rumbleT: 0, hintT: 0,
};
const inj = [];    // injected mouse deltas for automated tests
window.__P1 = {
  S, T, rocks, water, turret, player, cam,
  swipe(dx, dy, frames = 8) { for (let i = 0; i < frames; i++) inj.push([dx / frames, dy / frames]); },
  heldSpeed() { const g = S.grasp; if (!g) return 0; if (g.type === 'mass') return g.body.vel.length(); return 0; },
};

/* ------------------------------------------------------------------ HUD */
const mMass = G.hud.meter('Held mass', '#d9a35a');
const mSpeed = G.hud.meter('Release speed', '#7fe08a');
const hudRoot = document.getElementById('hud');
const hintEl = document.createElement('div'); hintEl.className = 'p1-hint'; hudRoot.appendChild(hintEl);
let _hintLast = '';
function hint(text) { if (text !== _hintLast) { hintEl.textContent = text; _hintLast = text; } }
let _lastLabels = ['', ''];
function hintFlash(text, color = '#ffd28a') { if (time - S.hintT > 1.2) { G.hud.toast(text, color); S.hintT = time; } }

/* ------------------------------------------------------------------ audio */
let holdLoop = null, waterLoop = null;
function ensureLoops() { if (!holdLoop) { holdLoop = G.sfx.loop('rumble'); waterLoop = G.sfx.loop('water'); } }

/* ------------------------------------------------------------------ temps */
const _v = new V3(), _v2 = new V3(), _f = new V3(), _r = new V3(), _h = new V3(), _chest = new V3(), _aim = new V3(), _a = new V3(), _c = new V3(), _hv = new V3();

/* ------------------------------------------------------------------ hand target */
function handFromAngles(out) {
  player.chest(_chest);
  cam.flatForward(_f); cam.flatRight(_r);
  const ce = Math.cos(S.el), se = Math.sin(S.el), ca = Math.cos(S.az), sa = Math.sin(S.az);
  _h.set(_f.x * ca + _r.x * sa, 0, _f.z * ca + _r.z * sa);
  out.copy(_chest).addScaledVector(_h, ce * S.r);
  out.y += se * S.r;
  if (out.y < -0.8) out.y = -0.8;
  return out;
}
function anglesFromPoint(p) {
  player.chest(_chest);
  _v.subVectors(p, _chest);
  cam.flatForward(_f); cam.flatRight(_r);
  const fx = _v.dot(_f), rx = _v.dot(_r);
  S.az = clamp(Math.atan2(rx, fx), -T.azMax, T.azMax);
  S.el = clamp(Math.atan2(_v.y, Math.hypot(fx, rx)), T.elMin, T.elMax);
  return _v.length();
}

/* ------------------------------------------------------------------ grasp target */
function findGraspTarget() {
  const o = G.camera.position, d = cam.aimDir(_aim);
  const sh = world.raycast(o, d, T.graspRange + 8, { bodies: false });
  const tS = sh ? sh.distance : Infinity;
  let best = null, bestScore = Infinity;
  for (const b of world.bodies) {
    if (!b.alive) continue;
    const u = b.userData;
    const solid = u.kind === 'rock' || u.kind === 'ice';
    const wat = u.kind === 'water' && S.element === 'water';
    if ((!solid && !wat) || u.held) continue;
    _v.subVectors(b.pos, o);
    const t = _v.dot(d);
    if (t < 2 || t > T.graspRange + 4 || t > tS + b.radius + 0.6) continue;
    const perp = Math.sqrt(Math.max(0, _v.lengthSq() - t * t));
    const tol = b.radius + 0.3 + t * (u.hostile ? 0.08 : 0.035);
    if (perp > tol) continue;
    const score = perp / tol + t * 0.01 - (u.hostile ? 0.5 : 0);
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return { body: best, hit: sh };
}

function beginGrasp() {
  const { body, hit } = findGraspTarget();
  if (body) {
    if (body.userData.kind === 'water') { const list = water.gather(body.pos, 3.2); if (list) return startWater(list, body.pos); }
    else return startMass(body, false);
  }
  if (!hit || hit.distance > T.graspRange) { G.sfx.play('pop', { vol: 0.25, pitch: 0.6 }); hintFlash('nothing in reach'); return; }
  if (S.element === 'water') {
    const pool = water.poolAt(hit.point);
    if (pool) {
      const list = water.draw(hit.point, 34);
      G.sfx.play('splash', { vol: 0.7, pitch: 0.9 });
      return startWater(list, hit.point);
    }
    if (water.looseNear(hit.point, 3.2) >= 3) { const list = water.gather(hit.point, 3.2); if (list) return startWater(list, hit.point); }
    hintFlash('No water there — aim at a blue pool or a puddle', '#8fd0ff');
    return;
  }
  startCharge(hit);
}

function initHand(dist) {
  S.rTarget = T.rDefault;
  S.r = clamp(dist, T.rMin, T.graspRange);
  if (I.activeDevice === 'pad') padAngles(true);
  handFromAngles(S.hand); S.handPrev.copy(S.hand); S.handVel.set(0, 0, 0); S.elRate = 0;
}

function startMass(body, ripped) {
  const u = body.userData;
  S.grasp = { type: 'mass', body, ripT: ripped ? 0 : 1 };
  u.held = true; u.owner = 'player'; u.emerging = ripped ? 0.3 : 0;
  if (u.hostile) {
    u.hostile = false; if (u.marker) { markers.kill(u.marker); u.marker = null; }
    S.catches++;
    G.hud.toast('CAUGHT!', '#ffd24a'); G.sfx.play('crack', { vol: 0.6, pitch: 1.3 }); cam.shake(0.25); I.rumble(0.5, 0.7, 140);
    G.fx.burst(body.pos, 20, { color: 0xffc060, size: 0.35, life: 0.35, spread: 6 });
  }
  body.gravityScale = ripped ? 1 : 0; body.life = Infinity;
  const dist = anglesFromPoint(body.pos);
  initHand(dist);
  S.rTarget = T.rDefault + body.radius * 0.7;
  if (!ripped) G.sfx.play('pop', { vol: 0.35, pitch: 0.7 + 0.4 / body.radius });
}

function startWater(list, p) {
  S.grasp = { type: 'water', drops: list };
  const dist = anglesFromPoint(p);
  initHand(dist);
  S.rTarget = T.rDefault + 0.4;
}

function startCharge(hit) {
  const n = hit.normal.clone();
  const dist = anglesFromPoint(hit.point);
  S.grasp = { type: 'charge', point: hit.point.clone(), normal: n, ground: !hit.box && n.y > 0.7, t: 0, size: T.ripMinR, az0: null, el0: null, ringT: 0, decal: decals.spawn(hit.point, n, 0.6, 12) };
  initHand(dist);
  G.sfx.play('crack', { vol: 0.25, pitch: 0.6 });
}

/* ------------------------------------------------------------------ rip a chunk out of the earth */
function rip(g, launchOverride) {
  const r = g.size, n = g.normal;
  let launch = launchOverride ?? clamp(S.elRate * T.rDefault * 0.75, 2.5, 24);
  const pos = g.point.clone().addScaledVector(n, g.ground ? -r * 0.35 : r + 0.05);
  const b = makeRock(pos, n.clone().multiplyScalar(launch), r, { mat: slabMat, owner: 'player' });
  if (g.ground) b.collideStatic = false;
  const m = b.mass;
  // FX
  const p0 = g.point;
  G.dust.burst(p0, 30 + r * 40, { color: 0x8a7a64, size: 0.9 + r, life: 1.1, spread: 3 + launch * 0.2, upBias: 1.5, alpha: 0.55, grow: 2.2, drag: 2, jitter: r * 1.5 });
  G.dust.burst(p0, 16 + r * 20, { color: 0x4a3c2c, size: 0.22, life: 1.0, spread: 5 + launch * 0.35, upBias: 2.5, gravity: -22, drag: 0.3, alpha: 1, jitter: r });
  G.rings.spawn(p0.clone().addScaledVector(n, 0.05), { color: 0xcbb89a, maxRadius: 1.5 + r * 2.5 + launch * 0.1, life: 0.45, normal: n, opacity: 0.6 });
  g.decal.m.scale.setScalar(r * 3.4); g.decal.t = 0;
  G.sfx.play('crack', { vol: 0.5 + r * 0.4, pitch: 1.2 - r * 0.4 });
  G.sfx.play('thud', { vol: 0.4 + r * 0.5 + launch * 0.015, pitch: 1.3 - r * 0.5 });
  cam.shake(0.1 + r * 0.12 + launch * 0.012);
  I.rumble(0.3 + r * 0.4, 0.4, 160);
  // uplift anything standing on it (eruption)
  if (g.ground) {
    for (const d of G.dummies.list) {
      if (d.dead > 0) continue;
      const dx = d.pos.x - p0.x, dz = d.pos.z - p0.z;
      if (dx * dx + dz * dz < (r + 0.9) ** 2) G.dummies.hit(d, _v.set(dx * 20, launch * 36, dz * 20), 0.5 * m * launch * launch * 0.03, p0.clone().setY(0.8));
    }
    for (const o of world.bodies) {
      if (o === b || !o.alive || o.userData.player) continue;
      const dx = o.pos.x - p0.x, dz = o.pos.z - p0.z;
      if (dx * dx + dz * dz < (r + 1.2) ** 2 && o.pos.y < 1.5) o.vel.y += launch * 0.8;
    }
  }
  if (launch > 14) G.hud.toast('ERUPT', '#ffb860');
  startMass(b, true);
  return b;
}

/* ------------------------------------------------------------------ release / throw */
function onThrow(sp, mass) {
  S.lastThrow = sp; S.bestThrow = Math.max(S.bestThrow, sp);
  G.sfx.play('whoosh', { vol: clamp(sp / 35, 0.15, 1), pitch: 0.6 + sp / 55 + 0.3 / Math.max(0.5, Math.cbrt(mass)) });
  S.fovKick = Math.max(S.fovKick, Math.min(7, sp * 0.13));
  if (sp > 18) cam.shake(Math.min(0.25, sp * 0.004 * Math.cbrt(mass) * 0.4));
  I.rumble(Math.min(1, mass / 60), Math.min(1, sp / 40), 90);
}

function releaseGrasp() {
  const g = S.grasp; if (!g) return;
  S.grasp = null;
  if (g.type === 'charge') { const b = rip(g, 6.5); releaseGraspMass(b); S.grasp = null; return; }
  if (g.type === 'mass') { releaseGraspMass(g.body); return; }
  if (g.type === 'water') {
    water.release(g.drops);
    water.stats(g.drops, _c, _hv);
    onThrow(_hv.length(), g.drops.length * 0.45);
    G.sfx.play('splash', { vol: 0.35, pitch: 1.4 });
  }
}
function releaseGraspMass(b) {
  if (!b || !b.alive) return;
  const u = b.userData;
  u.held = false; b.gravityScale = 1; b.life = b.age + (u.kind === 'ice' ? 20 : 30);
  S.grasp = null;
  onThrow(b.vel.length(), b.mass);
}

/* ------------------------------------------------------------------ RMB / LT actions */
function shatter(b) {
  const u = b.userData, ice = u.kind === 'ice';
  const n = ice ? 6 : (b.radius > 0.75 ? 6 : 5);
  const rr = Math.max(0.16, b.radius * 0.55);
  const m = b.mass / n;
  const grp = 100 + (b.id % 1000);
  const sp0 = b.vel.length();
  for (let i = 0; i < n; i++) {
    _v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
    const pos = b.pos.clone().addScaledVector(_v, b.radius * 0.45);
    const vel = b.vel.clone().addScaledVector(_v, T.shatterSpread * (0.6 + Math.random() * 0.6));
    const s = makeRock(pos, vel, rr, { kind: ice ? 'ice' : 'rock', mass: m, owner: 'player', life: 9, dense: u.dense || u.compress > 0.35, mat: u.ownMat ? u.ownMat : undefined });
    s.group = grp; s.userData.ungroupAt = time + 0.18; s.userData.shard = true;
  }
  G.dust.burst(b.pos, 30, { color: ice ? 0xdff4ff : 0x8a7a64, size: 0.7, life: 0.6, spread: 5, alpha: 0.6, grow: 2 });
  G.fx.burst(b.pos, 18, { color: ice ? 0x9fdcff : 0xffb060, size: 0.3, life: 0.3, spread: 9 });
  G.sfx.play(ice ? 'ice' : 'crack', { vol: 0.9, pitch: 0.9 });
  cam.shake(0.2); I.rumble(0.6, 0.8, 120);
  b.alive = false; S.grasp = null;
  onThrow(sp0, b.mass);
  G.hud.toast('SHATTER', ice ? '#bfeaff' : '#ffb860');
}

function compress(b, dt) {
  const u = b.userData;
  if (u.compress >= 1) return;
  if (!u.ownMat) { u.ownMat = (b.mesh.material).clone(); b.mesh.material = u.ownMat; u.ownMat.emissive = new THREE.Color(0xff5a10); }
  u.compress = Math.min(1, u.compress + dt / 0.9);
  b.radius = u.baseR * (1 - 0.4 * u.compress);
  b.mesh.scale.setScalar(b.radius);
  u.ownMat.emissiveIntensity = u.compress * 0.9;
  u.ownMat.color.setScalar(1 - u.compress * 0.45).multiply(_c.set(0x8a7a66));
  u.dense = u.compress > 0.35;
  // particles sucked in
  for (let i = 0; i < 2; i++) {
    _v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
    _v2.copy(b.pos).addScaledVector(_v, b.radius * 2.6);
    G.dust.emit({ pos: _v2, vel: _v.multiplyScalar(-b.radius * 6).add(b.vel), color: 0x6a5a48, size: 0.3, life: 0.35, alpha: 0.7 });
  }
  if (Math.random() < dt * 10) G.sfx.play('crack', { vol: 0.25, pitch: 0.5 + u.compress, minGap: 0.08 });
  if (u.compress >= 1) { G.hud.toast('COMPRESSED', '#ff8a40'); G.sfx.play('thud', { vol: 0.6, pitch: 1.6 }); I.rumble(0.7, 0.3, 120); }
}

function freeze(g) {
  const n = water.stats(g.drops, _c, _hv);
  if (n < 3) return;
  for (const d of g.drops) d.alive = false;
  const r = 0.36 + Math.cbrt(n) * 0.06;
  const ice = makeRock(_c.clone(), _hv.clone(), r, { kind: 'ice', mass: n * 0.45, owner: 'player' });
  G.dust.burst(_c, 30, { color: 0xe8f8ff, size: 0.6, life: 0.6, spread: 3, alpha: 0.7, grow: 2 });
  G.fx.burst(_c, 24, { color: 0x8fd8ff, size: 0.3, life: 0.4, spread: 5 });
  G.sfx.play('ice', { vol: 1, pitch: 0.8 }); G.sfx.play('crack', { vol: 0.4, pitch: 1.8 });
  I.rumble(0.3, 0.8, 120); cam.shake(0.12);
  G.hud.toast('FREEZE', '#bfeaff');
  S.grasp = null;
  startMass(ice, false);
  S.grasp.ripT = 1;
}

function shatterIce(b) {
  if (!b.alive) return;
  b.alive = false;
  G.fx.burst(b.pos, 30, { color: 0xa8e4ff, size: 0.28, life: 0.45, spread: 8 });
  G.dust.burst(b.pos, 20, { color: 0xf0fbff, size: 0.35, life: 0.8, spread: 5, gravity: -18, drag: 0.5, alpha: 0.9 });
  G.sfx.play('ice', { vol: 0.9, pitch: 0.9 + Math.random() * 0.3 });
}

/* ------------------------------------------------------------------ impacts */
const contactQ = [], slamQ = [], iceQ = [];
let splashT = 0;
world.onContact((a, b, speed) => { contactQ.push(a, b, speed); });
world.onStatic((b, speed, n, kind) => {
  const u = b.userData;
  if (u.kind === 'rock' || u.kind === 'ice') {
    if (u.hostile) { u.hostile = false; if (u.marker) { markers.kill(u.marker); u.marker = null; } }
    if (u.kind === 'ice' && speed > 9 && !u.held) { iceQ.push(b); return; }
    if (speed > 3 && time - u.fxT > 0.12) { u.fxT = time; impactFx(b, speed, n); }
    if (kind !== 'wall' && n.y > 0.7 && speed > T.slamSpeed && u.owner === 'player' && time - u.slamT > 0.3) { u.slamT = time; slamQ.push(b, speed); }
  } else if (u.kind === 'water') {
    if (!u.held) {
      u.loose = true;
      if (speed > 3) {
        G.dust.burst(b.pos, 3, { color: 0xa6dcff, size: 0.28, life: 0.5, spread: 2.5 + speed * 0.1, upBias: 2, gravity: -14, alpha: 0.75 });
        if (time - splashT > 0.08) { splashT = time; G.sfx.play('splash', { vol: Math.min(0.6, speed / 30), pitch: 1 + Math.random() * 0.4, minGap: 0.06 }); }
        b.vel.multiplyScalar(0.35);
      }
    }
  }
});

function impactFx(b, speed, n) {
  const r = b.radius, m = b.mass;
  const E = 0.5 * m * speed * speed;
  G.dust.burst(b.pos.clone().addScaledVector(n, -r * 0.8), Math.min(36, 4 + speed * r * 1.6), { color: 0x8a7a64, size: 0.6 + r * 0.7, life: 0.8, spread: 1.5 + speed * 0.15, alpha: 0.5, grow: 2, drag: 2.5 });
  if (speed > 7) G.dust.burst(b.pos, Math.min(16, speed * 0.8), { color: 0x4a3c2c, size: 0.18, life: 0.8, spread: 3 + speed * 0.2, upBias: 2, gravity: -22, drag: 0.3 });
  G.sfx.play('thud', { vol: clamp(E / 6000, 0.08, 1), pitch: clamp(1.5 - r * 0.6, 0.6, 1.6) + Math.random() * 0.1, minGap: 0.04 });
  if (speed > 12) G.sfx.play('crack', { vol: clamp(E / 15000, 0.1, 0.8), pitch: 1.1 - r * 0.3, minGap: 0.05 });
  cam.shake(clamp(E / 40000, 0, 0.4));
}

function slam(b, speed) {
  if (!b.alive) return;
  const m = b.mass, E = 0.5 * m * speed * speed;
  const p = _v.set(b.pos.x, 0.05, b.pos.z).clone();
  const R = clamp(1.8 + Math.sqrt(E) / 14, 2, 9);
  const force = clamp(E / 450, 3, 18);
  const dmg = clamp(E / 110, 4, 80);
  G.dummies.radial(p, R, force, dmg);
  for (const o of world.bodies) {
    if (o === b || !o.alive || o.userData.held || o.userData.player) continue;
    const d = o.pos.distanceTo(p);
    if (d < R) { const k = 1 - d / R; _v2.subVectors(o.pos, p).setY(0).normalize().multiplyScalar(force * k * 0.6); _v2.y = force * k * 0.9; o.vel.add(_v2); }
  }
  // player knock if very close
  G.rings.spawn(p, { color: 0xe8d4b0, maxRadius: R, life: 0.5, opacity: 0.75 });
  G.rings.spawn(p, { color: 0xffffff, maxRadius: R * 0.6, life: 0.3, opacity: 0.6 });
  G.dust.burst(p, Math.min(90, 20 + R * 8), { color: 0x9a8a72, size: 1.2, life: 1.2, spread: R * 1.6, upBias: 0.5, alpha: 0.5, grow: 2.5, drag: 3 });
  G.dust.burst(p, Math.min(40, 10 + R * 3), { color: 0x4a3c2c, size: 0.25, life: 1.1, spread: 6 + R, upBias: 2.5, gravity: -22, drag: 0.3 });
  decals.spawn(p, _v2.set(0, 1, 0), Math.min(7, R * 0.9), 10);
  G.sfx.play('thud', { vol: 1, pitch: 0.55 }); G.sfx.play('crack', { vol: 0.7, pitch: 0.6 });
  cam.shake(clamp(0.15 + E / 14000, 0.15, 0.85));
  G.hitStop = Math.max(G.hitStop, clamp(E / 90000, 0.02, 0.1));
  I.rumble(1, 0.6, 220);
  if (R > 4) G.hud.toast('SLAM', '#ffcf7a');
}

const dmgEarth = { filter: b => b.userData.kind === 'rock' && !b.userData.dense, minSpeed: 5, damageScale: 1, maxDamage: 150, onHit: onDummyBody };
const dmgDense = { filter: b => (b.userData.kind === 'rock' && b.userData.dense) || b.userData.kind === 'ice', minSpeed: 5, damageScale: 2.0, maxDamage: 190, onHit: onDummyBody };
const dmgWater = { filter: b => b.userData.kind === 'water', minSpeed: 4, damageScale: 0.45, maxDamage: 12, bounce: 0.05, onHit: onDummyBody };
function onDummyBody(d, b, dmg) {
  const u = b.userData;
  if (u.kind === 'ice') { iceQ.push(b); }
  else if (u.kind === 'water') {
    G.dust.burst(b.pos, 4, { color: 0xa6dcff, size: 0.3, life: 0.5, spread: 4, gravity: -12, alpha: 0.8 });
    if (time - splashT > 0.05) { splashT = time; G.sfx.play('splash', { vol: 0.5, pitch: 1.2, minGap: 0.05 }); }
  } else {
    G.dust.burst(b.pos, 10 + dmg * 0.2, { color: 0xc9a85a, size: 0.45, life: 0.6, spread: 4 + dmg * 0.05, alpha: 0.7 });
    G.dust.burst(b.pos, 8, { color: 0x4a3c2c, size: 0.18, life: 0.7, spread: 6, upBias: 2, gravity: -22 });
  }
}
G.dummies.onHit((d, dmg) => {
  S.bestHit = Math.max(S.bestHit, dmg);
  if (dmg >= 12) {
    G.hitStop = Math.max(G.hitStop, clamp(0.02 + dmg * 0.0006, 0.02, 0.11));
    cam.shake(clamp(dmg / 170, 0.05, 0.7));
    I.rumble(clamp(dmg / 90, 0.2, 1), 0.6, 120 + dmg);
    G.sfx.play('hit', { vol: clamp(dmg / 70, 0.3, 1), pitch: 1.1 - Math.min(0.5, dmg / 300) });
    if (dmg >= 25) G.sfx.play('thud', { vol: 0.7, pitch: 0.8 });
  }
  if (dmg >= 100) G.hud.toast(`CRUSHING ${Math.round(dmg)}`, '#ffcf4a');
});

function processContacts() {
  for (let i = 0; i < contactQ.length; i += 3) {
    const a = contactQ[i], b = contactQ[i + 1], speed = contactQ[i + 2];
    const ua = a.userData, ub = b.userData;
    // hostile boulders hitting anything stop being hostile; held mass = BLOCK
    for (const [h, o] of [[a, b], [b, a]]) {
      const uh = h.userData, uo = o.userData;
      if (!uh.hostile) continue;
      uh.hostile = false; if (uh.marker) { markers.kill(uh.marker); uh.marker = null; }
      if (uo.held) {
        S.blocks++;
        _v.addVectors(h.pos, o.pos).multiplyScalar(0.5);
        G.fx.burst(_v, 24, { color: 0xffd080, size: 0.35, life: 0.3, spread: 9 });
        G.dust.burst(_v, 20, { color: 0x8a7a64, size: 0.8, life: 0.7, spread: 4, alpha: 0.6, grow: 2 });
        G.sfx.play('crack', { vol: 0.9, pitch: 0.8 }); G.sfx.play('thud', { vol: 0.7 });
        cam.shake(0.3); I.rumble(0.8, 0.5, 150); G.hitStop = Math.max(G.hitStop, 0.04);
        G.hud.toast('BLOCKED', '#9fe0ff');
      }
    }
    if ((ua.kind === 'ice' && speed > 9 && (!ua.held || speed > 18)) ) iceQ.push(a);
    if ((ub.kind === 'ice' && speed > 9 && (!ub.held || speed > 18))) iceQ.push(b);
    if (ua.kind === 'rock' && ub.kind === 'rock' && speed > 8) {
      _v.addVectors(a.pos, b.pos).multiplyScalar(0.5);
      G.dust.burst(_v, Math.min(20, speed), { color: 0x8a7a64, size: 0.6, life: 0.6, spread: 3, alpha: 0.5, grow: 2 });
      G.sfx.play('crack', { vol: Math.min(0.8, speed / 30), pitch: 1 + Math.random() * 0.3, minGap: 0.05 });
      cam.shake(Math.min(0.2, speed * 0.006));
    }
  }
  contactQ.length = 0;
  for (let i = 0; i < slamQ.length; i += 2) slam(slamQ[i], slamQ[i + 1]);
  slamQ.length = 0;
  for (const b of iceQ) shatterIce(b);
  iceQ.length = 0;
}

/* ------------------------------------------------------------------ pad hand mapping */
function padAngles(snap) {
  const rx = I.pad.rx, ry = I.pad.ry;
  const azT = rx * T.padReachAz;
  const elT = T.padAnchorEl + (ry < 0 ? -ry * T.padReachUp : -ry * T.padReachDown);
  if (snap) { S.az = azT; S.el = elT; return; }
  return [azT, elT];
}

/* ------------------------------------------------------------------ main update */
let lastNow = performance.now();
G.update = (dt) => {
  const now = performance.now();
  const realDt = clamp((now - lastNow) / 1000, 1 / 240, 1 / 20);
  lastNow = now;
  time += dt;
  ensureLoops();
  processContacts();

  // ---- raw inputs
  let mdx = I.mouse.dx, mdy = I.mouse.dy;
  if (inj.length) { const [a, b] = inj.shift(); mdx += a; mdy += b; }
  const rt = I.pad.rt;
  const lmb = I.mouse.buttons[0];
  const graspDown = lmb || rt > (S.grasp ? 0.12 : 0.3);
  const graspPressed = I.mouse.pressed[0] || (rt > 0.3 && S.prevRt <= 0.3);
  S.prevRt = rt;
  const padDrive = !lmb && rt > 0.12;
  const grip = padDrive ? 0.2 + 0.8 * clamp((rt - 0.12) / 0.83, 0, 1) : 1;

  // ---- discrete actions
  if (I.keyPressed('Tab') || I.btnPressed(PAD.Y)) {
    if (S.grasp) releaseGrasp();
    S.element = S.element === 'earth' ? 'water' : 'earth';
    G.hud.toast(S.element === 'earth' ? 'EARTH' : 'WATER', S.element === 'earth' ? '#e0b070' : '#7fd0ff');
    G.sfx.play(S.element === 'earth' ? 'thud' : 'splash', { vol: 0.5, pitch: 1.3 });
  }
  if (I.keyPressed('KeyT') || I.btnPressed(PAD.UP)) { turret.setOn(!turret.on); G.hud.toast(`TURRET ${turret.on ? 'ON' : 'OFF'}`, '#ff9a7a'); }
  if (I.keyPressed('KeyR') || I.btnPressed(PAD.RS)) { cam.pitch = -0.22; if (S.grasp) { S.az = 0; S.el = 0.3; } S.rTarget = T.rDefault; }

  // ---- grasp start / end
  if (!S.grasp && graspPressed) beginGrasp();
  else if (S.grasp && !graspDown) releaseGrasp();

  // ---- look vs hand (mouse clutch)
  const grasping = !!S.grasp;
  if (!grasping) {
    cam.look(mdx * T.lookSens + I.pad.rx * 3.0 * realDt, mdy * T.lookSens + I.pad.ry * 2.4 * realDt);
  } else {
    const elPrev = S.el;
    if (padDrive) {
      const [azT, elT] = padAngles(false);
      const k = 1 - Math.exp(-35 * realDt);
      S.az += (azT - S.az) * k; S.el += (elT - S.el) * k;
      // reduced look + edge-turn so holding the stick at the rim spins you round (hammer throw)
      const edge = Math.max(0, Math.abs(I.pad.rx) - 0.9) / 0.1;
      cam.look(I.pad.rx * 3.0 * realDt * 0.1 + Math.sign(I.pad.rx) * edge * 1.8 * realDt, 0);
    } else {
      cam.look(mdx * T.lookSens * T.graspLook, mdy * T.lookSens * T.graspLook);
      S.az += mdx * T.handSens;
      S.el = clamp(S.el - mdy * T.handSens, T.elMin, T.elMax);
      if (S.az > T.azMax) { cam.look(S.az - T.azMax, 0); S.az = T.azMax; }
      if (S.az < -T.azMax) { cam.look(S.az + T.azMax, 0); S.az = -T.azMax; }
    }
    const er = (S.el - elPrev) / realDt;
    S.elRate = Math.abs(er) > Math.abs(S.elRate) ? er : S.elRate * 0.6 + er * 0.4;
    // depth
    S.rTarget = clamp(S.rTarget - I.mouse.wheel * 0.7 + ((I.btn(PAD.RB) ? 1 : 0) - (I.btn(PAD.LB) ? 1 : 0)) * 9 * realDt, T.rMin, T.rMax);
    const rate = S.r > T.rMax ? 20 : 30;
    const dr = clamp((S.rTarget - S.r) * Math.min(1, 10 * realDt), -rate * realDt, rate * realDt);
    S.r += dr;
    handFromAngles(S.hand);
    _v.subVectors(S.hand, S.handPrev).multiplyScalar(1 / realDt);
    S.handVel.lerp(_v, 0.6);
    S.handPrev.copy(S.hand);
  }

  // ---- RMB / LT
  const rmbPressed = I.mouse.pressed[2] || I.btnPressed(PAD.LT);
  const rmbDown = I.mouse.buttons[2] || I.pad.lt > 0.5;
  const rmbReleased = I.mouse.released[2] || I.btnReleased(PAD.LT);
  if (rmbPressed) {
    S.rmbT = 0; S.rmbUsed = false;
    const g = S.grasp;
    if (g && g.type === 'water') { freeze(g); S.rmbUsed = true; }
    else if (!g && S.element === 'water') {
      const p = cam.aimPoint(world, T.graspRange);
      const list = water.gather(p, 3.5);
      if (list) { startWater(list, p); G.sfx.play('splash', { vol: 0.5, pitch: 0.8 }); }
      else hintFlash('No loose water near the crosshair', '#8fd0ff');
      S.rmbUsed = true;
    }
  }
  if (rmbDown && S.rmbT >= 0) {
    S.rmbT += realDt;
    const g = S.grasp;
    if (g && g.type === 'mass' && g.body.userData.kind === 'rock' && S.rmbT > 0.18 && !S.rmbUsed) compress(g.body, realDt);
  }
  if (rmbReleased) {
    const g = S.grasp;
    if (S.rmbT >= 0 && S.rmbT <= 0.18 && !S.rmbUsed && g && g.type === 'mass') shatter(g.body);
    S.rmbT = -1;
  }

  // ---- drive the grasped thing
  const g = S.grasp;
  let heldSpeed = 0, heldMass = 0, armTarget = null;
  if (g && g.type === 'charge') {
    if (g.az0 === null) { g.az0 = S.az; g.el0 = S.el; }
    g.t += dt;
    const f = Math.min(1, g.t / T.ripChargeTime);
    g.size = T.ripMinR + (T.ripMaxR - T.ripMinR) * (f * (2 - f));
    g.decal.m.scale.setScalar(0.6 + g.size * 2.6); g.decal.t = 0;
    g.ringT -= dt;
    if (g.ringT <= 0) { g.ringT = 0.22; G.rings.spawn(g.point.clone().addScaledVector(g.normal, 0.04), { color: 0xd8b880, maxRadius: g.size * 2.2, life: 0.3, normal: g.normal, opacity: 0.4 }); }
    for (let i = 0; i < 2; i++) {
      _v.set((Math.random() - 0.5) * g.size * 2.6, 0, (Math.random() - 0.5) * g.size * 2.6).add(g.point);
      G.dust.emit({ pos: _v, vel: _v2.set(0, 0.6 + Math.random() * 1.5 * f, 0), color: 0x8a7a64, size: 0.4 + f * 0.4, life: 0.7, alpha: 0.45, grow: 2 });
    }
    cam.shake(0.012 * f);
    const moved = Math.abs(S.az - g.az0) + Math.abs(S.el - g.el0) > 0.06;
    if (moved || g.t > T.ripAuto) rip(g, moved ? undefined : 4);
    heldMass = T.density * g.size ** 3; armTarget = g.point;
    if (holdLoop) holdLoop.set(0.25 + 0.5 * f, 0.5 + f * 0.4);
    if (I.activeDevice === 'pad' && time - S.rumbleT > 0.1) { S.rumbleT = time; I.rumble(0.15 + 0.5 * f, 0.1, 120); }
  }
  const g2 = S.grasp;
  if (g2 && g2.type === 'mass') {
    const b = g2.body, u = b.userData;
    g2.ripT += dt;
    const ramp = Math.min(1, 0.12 + g2.ripT / 0.5);
    b.gravityScale = 1 - ramp;
    const m = b.mass;
    const comp = u.compress;
    const aMax = Math.max(T.aFloor, Math.min(T.aCap, T.force / m) * (0.4 + 0.75 * grip) * (1 + comp * 0.9)) * ramp;
    const k = T.k * (0.3 + 0.7 * grip) * (1 + comp * 0.7);
    const c = 2 * Math.sqrt(k) * T.zeta;
    _a.subVectors(S.hand, b.pos).multiplyScalar(k);
    _v.subVectors(S.handVel, b.vel).multiplyScalar(c);
    _a.add(_v);
    const al = _a.length(); if (al > aMax) _a.multiplyScalar(aMax / al);
    b.vel.addScaledVector(_a, dt);
    const sp = b.vel.length(); if (sp > T.maxHeldSpeed) b.vel.multiplyScalar(T.maxHeldSpeed / sp);
    heldSpeed = b.vel.length(); heldMass = m; armTarget = b.pos;
  } else if (g2 && g2.type === 'water') {
    water.updateHeld(g2.drops, S.hand, S.handVel, dt, realDt, grip);
    for (let i = g2.drops.length - 1; i >= 0; i--) if (!g2.drops[i].alive) g2.drops.splice(i, 1);
    const n = water.stats(g2.drops, _c, _hv);
    heldSpeed = _hv.length(); heldMass = n * 0.45; armTarget = _c;
    if (n === 0) S.grasp = null;
  }

  // ---- audio + rumble for held mass
  if (holdLoop && (!g || g.type !== 'charge')) {
    const sf = Math.min(1, heldSpeed / 35);
    const isWater = S.grasp && S.grasp.type === 'water';
    holdLoop.set(S.grasp && !isWater ? 0.12 + sf * 0.8 * Math.min(1, 0.4 + heldMass / 40) : 0, 0.55 + sf * 1.4 - Math.min(0.3, heldMass / 200));
    waterLoop.set(isWater ? 0.2 + sf * 0.8 : 0, 0.7 + sf * 1.2);
  }
  if (S.grasp && S.grasp.type !== 'charge' && I.activeDevice === 'pad' && time - S.rumbleT > 0.1) {
    S.rumbleT = time;
    I.rumble(0.08 + Math.min(0.45, heldMass / 120), Math.min(0.6, heldSpeed / 60), 120);
  }

  // ---- player
  const mv = I.moveVector();
  const wish = cam.moveDir(mv, _v2);
  const sprint = I.key('ShiftLeft') || I.key('ShiftRight') || I.btn(PAD.B);
  let speedMul = sprint ? 1.6 : 1;
  if (S.grasp) speedMul *= 1 - 0.45 * Math.min(1, heldMass / 60);
  S.dodgeCd -= realDt;
  if (I.btnPressed(PAD.B) && S.dodgeCd <= 0 && player.grounded) {
    S.dodgeCd = 0.7;
    const dir = mv.x * mv.x + mv.y * mv.y > 0.04 ? _v.copy(wish).normalize() : cam.flatForward(_v).negate();
    player.body.vel.addScaledVector(dir, 11); player.body.vel.y += 2.5;
    G.dust.burst(player.feet, 12, { color: 0x8a7a64, size: 0.6, life: 0.5, spread: 3, alpha: 0.5, grow: 2 });
    G.sfx.play('whoosh', { vol: 0.4, pitch: 1.4 });
  }
  if (I.keyPressed('Space') || I.btnPressed(PAD.A)) player.jump(9);
  if (S.grasp) {
    _h.subVectors(S.hand, player.pos); player.faceDir(_h);
  }
  player.update(dt, wish, { speedMul, faceMove: !S.grasp });
  for (const side of ['L', 'R']) {
    const arm = player.arms[side];
    if (armTarget) { if (arm.target) arm.target.copy(armTarget); else player.setArmTarget(side, armTarget); }
    else if (arm.target) player.setArmTarget(side, null);
  }

  // ---- hostile boulders vs player / player masses vs turret
  const feet = player.feet;
  for (const b of rocks) {
    if (!b.alive) continue;
    const u = b.userData;
    if (u.ungroupAt && time > u.ungroupAt) { b.group = 0; u.ungroupAt = 0; }
    if (u.emerging > 0) { u.emerging -= dt; if (u.emerging <= 0 || b.pos.y > b.radius) { b.collideStatic = true; u.emerging = 0; } }
    if (u.hostile) {
      if (Math.random() < 0.6) G.fx.emit({ pos: b.pos, vel: _v.set(0, 0, 0), color: 0xff5a30, size: 0.5, life: 0.25, alpha: 0.5 });
      const cy = clamp(b.pos.y, feet.y + 0.35, feet.y + 1.55);
      const dx = b.pos.x - feet.x, dy = b.pos.y - cy, dz = b.pos.z - feet.z;
      if (dx * dx + dy * dy + dz * dz < (b.radius + 0.5) ** 2) {
        u.hostile = false; if (u.marker) { markers.kill(u.marker); u.marker = null; }
        S.hitsTaken++;
        player.knock(_v.copy(b.vel).setY(0).multiplyScalar(0.35).add(_v2.set(0, 5, 0)));
        b.vel.multiplyScalar(-0.25);
        cam.shake(0.55); I.rumble(1, 1, 250); G.hitStop = Math.max(G.hitStop, 0.06);
        G.sfx.play('thud', { vol: 1, pitch: 0.7 }); G.sfx.play('hit', { vol: 0.8, pitch: 0.7 });
        G.dust.burst(b.pos, 24, { color: 0x8a7a64, size: 0.8, life: 0.7, spread: 4, alpha: 0.6, grow: 2 });
        G.hud.toast('HIT!', '#ff6a5a');
      }
    } else if (u.owner === 'player' && time - u.turretT > 0.4) {
      const sp2 = b.vel.lengthSq();
      if (sp2 > 64 && b.pos.distanceToSquared(turret.headPos) < (turret.radius + b.radius) ** 2) {
        u.turretT = time;
        const sp = Math.sqrt(sp2);
        turret.hit(0.5 * b.mass * sp2 * 0.02);
        _v.subVectors(b.pos, turret.headPos).normalize();
        const vn = b.vel.dot(_v); if (vn < 0) b.vel.addScaledVector(_v, -1.4 * vn);
        G.fx.burst(turret.headPos, 30, { color: 0xffc060, size: 0.4, life: 0.4, spread: 10 });
        G.dust.burst(turret.headPos, 30, { color: 0x8a7a64, size: 1, life: 0.9, spread: 5, alpha: 0.6, grow: 2 });
        G.sfx.play('crack', { vol: 1, pitch: 0.7 }); G.sfx.play('thud', { vol: 1, pitch: 0.6 });
        cam.shake(0.3); G.hitStop = Math.max(G.hitStop, 0.07); I.rumble(0.9, 0.9, 200);
        if (u.wasTurret) { S.returns++; G.hud.toast('RETURNED TO SENDER!', '#ffd24a'); } else G.hud.toast(`TURRET STUNNED · ${sp.toFixed(0)} m/s`, '#ffd24a');
      }
    }
  }
  turret.update(dt, feet, player.vel);

  // ---- dummies
  G.dummies.processBodies(world.bodies, dmgEarth);
  G.dummies.processBodies(world.bodies, dmgDense);
  G.dummies.processBodies(world.bodies, dmgWater);

  // ---- HUD
  const massF = Math.min(1, heldMass / 60);
  mMass.set(massF);
  mSpeed.set(heldSpeed / 45);
  mSpeed.color(heldSpeed > 30 ? '#ff7a4a' : heldSpeed > 15 ? '#ffd24a' : '#7fe08a');
  const l1 = S.grasp ? `Held mass · ${heldMass.toFixed(heldMass < 10 ? 1 : 0)}` : 'Held mass';
  const l2 = S.grasp ? `Release speed · ${heldSpeed.toFixed(0)} m/s` : 'Release speed';
  if (l1 !== _lastLabels[0]) { mMass.label(l1); _lastLabels[0] = l1; }
  if (l2 !== _lastLabels[1]) { mSpeed.label(l2); _lastLabels[1] = l2; }
  const ec = S.element === 'earth' ? '#e0b070' : '#7fd0ff';
  G.hud.setStatus(
    `<b style="color:${ec}">${S.element.toUpperCase()}</b> &nbsp;·&nbsp; last throw <b>${S.lastThrow.toFixed(1)}</b> m/s (best ${S.bestThrow.toFixed(0)})<br>` +
    `best hit <b>${Math.round(S.bestHit)}</b> &nbsp;·&nbsp; catches ${S.catches} · blocks ${S.blocks} · returns ${S.returns} · hits taken ${S.hitsTaken}<br>` +
    `turret <b>${turret.on ? (turret.stun > 0 ? 'STUNNED' : 'ON') : 'OFF'}</b> (${I.activeDevice === 'pad' ? 'D↑' : 'T'})` +
    (padDrive ? ` &nbsp;·&nbsp; grip <b>${Math.round(grip * 100)}%</b>` : '')
  );
  const gg = S.grasp;
  if (!gg) hint(S.element === 'earth' ? 'hold LMB / RT on a rock or the ground' : 'hold LMB / RT on a blue pool or a puddle');
  else if (gg.type === 'charge') hint('hold still = bigger chunk · flick UP = erupt · move = pull it free');
  else if (gg.type === 'water') hint('swing — the tail whips · release to splash · RMB / LT = freeze');
  else hint('swing and RELEASE at the right moment · wheel / LB RB = depth · RMB / LT: tap shatter, hold compress');
};

/* ------------------------------------------------------------------ late update: visuals */
const _q = new THREE.Quaternion(), _ax = new V3();
G.lateUpdate = (dt) => {
  // rock spin (rolling feel), ice faces its velocity
  for (const b of rocks) {
    if (!b.alive || !b.mesh) continue;
    const u = b.userData;
    if (u.kind === 'ice') {
      if (b.vel.lengthSq() > 4) { _v.copy(b.pos).add(b.vel); b.mesh.lookAt(_v); }
      else b.mesh.rotateY(dt * 1.5);
    } else {
      _ax.set(b.vel.z, 0, -b.vel.x);
      const l = _ax.length();
      if (l > 0.05) { _ax.multiplyScalar(1 / l); b.mesh.rotateOnWorldAxis(_ax, (l / b.radius) * dt * (b.grounded ? 1 : 0.35)); }
    }
    // speed trails
    if (u.owner === 'player') {
      const sp2 = b.vel.lengthSq();
      if (sp2 > 196 && !b.grounded) {
        G.dust.emit({ pos: b.pos, vel: _v.set(0, 0, 0), color: u.kind === 'ice' ? 0xe0f6ff : 0x9a8a74, size: b.radius * 1.5, life: 0.35, alpha: 0.32, grow: 1.7 });
        if (u.held || u.dense) G.fx.emit({ pos: b.pos, vel: _v.set(0, 0, 0), color: u.dense ? 0xff7a30 : 0xffc070, size: b.radius * 0.9, life: 0.18, alpha: 0.45 });
      }
    }
  }
  water.update(dt, time);
  decals.update(dt);
  markers.update(dt);

  // camera
  const holding = !!S.grasp;
  cam.distance += ((holding ? 6.4 : 5.5) - cam.distance) * Math.min(1, dt * 4);
  cam.update(dt, player.feet);
  G.engine.followShadow(player.feet);
  S.fovKick = Math.max(0, S.fovKick - dt * 14);
  const fov = 65 + S.fovKick;
  if (Math.abs(G.camera.fov - fov) > 0.01) { G.camera.fov = fov; G.camera.updateProjectionMatrix(); }

  // reticle + tether
  const g = S.grasp;
  if (g && g.type !== 'charge') {
    const isWater = g.type === 'water';
    const isIce = g.type === 'mass' && g.body.userData.kind === 'ice';
    const col = isWater ? 0x7fd6ff : isIce ? 0xc8f0ff : 0xffb85a;
    let target, sp;
    if (isWater) { water.stats(g.drops, _c, _hv); target = _c; sp = _hv.length(); }
    else { target = g.body.pos; sp = g.body.vel.length(); }
    reticle.set(S.hand, G.camera, col, 0.8 + Math.min(1.2, S.r * 0.08), time);
    player.hand('R', _v2);
    const dist = _v2.distanceTo(target);
    tether.set(_v2, target, dist * 0.12, col, 0.35 + Math.min(0.55, sp / 50));
    for (let i = 0; i < 2; i++) {
      tether.at(Math.random(), _v);
      G.fx.emit({ pos: _v, vel: _a.set((Math.random() - .5) * 0.5, 0.3, (Math.random() - .5) * 0.5), color: col, size: 0.14 + sp * 0.003, life: 0.25, alpha: 0.6 });
    }
  } else if (g && g.type === 'charge') {
    reticle.hide();
    player.hand('R', _v2);
    tether.set(_v2, g.point, 0.2, 0xffb85a, 0.25 + 0.4 * Math.min(1, g.t / T.ripChargeTime));
  } else { reticle.hide(); tether.hide(); }
};

G.start();
