// Prototype 3 — Universal Physics Verbs.
// Five verbs (SOURCE / IMPULSE / CHANNEL / FORM / REDIRECT) that work on any matter; elements only change what SOURCE pulls.
import * as THREE from 'three';
import { bootstrap } from '../core/game.js';
import { Player, floatText } from '../core/actors.js';
import { ThirdPersonCam } from '../core/cameras.js';
import { Body } from '../core/physics.js';
import { PAD } from '../core/input.js';
import { Turrets, RingCourse, Pillars, Craters, SurfRocks, fmtTime } from './arena.js';

/* ============================== tuning ============================== */
const CAP = 8;                 // max held matter (captures may exceed up to CAP+2)
const RUN = 7.5, SURF = 16, JUMP = 9.5, AIR_ACC = 16;
const REDIR_WINDOW = 0.35, REDIR_CD = 0.6, REDIR_RANGE = 3, PERFECT_TTI = 0.12, PERFECT_MULT = 1.5;
const AIR_SOURCE_BUDGET = 2;
const FORMS = ['SPHERE', 'WALL', 'BLADE', 'WAVE'];
const ELEMENTS = ['earth', 'air', 'fire'];
const MAT = {
  earth: { name: 'EARTH', color: '#d2a46a', radius: 0.4, mass: 4, impulse: 38, frags: 5, fragSpeed: 36, fragMass: 0.5, launch: 16, rate: 0.16, perAct: 2, grav: 0.35, life: 4 },
  air:   { name: 'AIR', color: '#e8f6ff', radius: 0.45, mass: 0.3, impulse: 40, frags: 1, launch: 13, rate: 0.09, perAct: 3 },
  fire:  { name: 'FIRE', color: '#ff8a3a', radius: 0.26, mass: 0.5, impulse: 55, frags: 4, fragSpeed: 26, fragMass: 0.25, launch: 14, rate: 0.1, perAct: 2, grav: 0.1, life: 1.2, cost: 14 },
  bolt:  { name: 'BOLT', color: '#ff5cf0', radius: 0.3, mass: 2, impulse: 30, frags: 4, fragSpeed: 40, fragMass: 0.6, launch: 12, grav: 0, life: 4 },
};

/* ============================== bootstrap ============================== */
const concept = `
<ul>
  <li><b>Five verbs, every element.</b> <b>SOURCE</b> (hold E) rips matter into orbit &middot; <b>IMPULSE</b> (LMB) punches one piece out &middot;
      <b>CHANNEL</b> (hold RMB) streams it &middot; <b>FORM</b> (F / wheel) reshapes what you hold &middot; <b>REDIRECT</b> (Shift) catches anything flying past you.</li>
  <li><b>No special moves — only momentum.</b> Shots inherit your velocity, strafing (A/D) angles + curves them, recoil pushes you back.
      Impulse <b>steeply down</b> and the rock hits the ground and launches <i>you</i>.</li>
  <li><b>1 / 2 / 3</b> only change what SOURCE pulls: Earth from the ground in reach, Air from anywhere, Fire from your stamina. Mid-air you get <b>2 air-sources</b> per airtime.</li>
  <li><b>Redirect late</b> (projectile &lt; 0.12 s from you) = <b>PERFECT</b>: it keeps its speed &times;1.5 and your next impulse adds to it. Works on turret bolts <i>and your own shots</i>.</li>
</ul>
<div class="tech"><b>Techniques to discover:</b> rocket jump &middot; jump&rarr;launch stack &middot; ground-surf &rarr; jump &rarr; launch &middot; wall-then-launch (WALL form, aim down)
 &middot; mid-air re-source chain &middot; own-shot redirect curve &middot; blade spin &middot; return-to-sender &middot; wave juggle &middot; strafe-curve &middot; recoil air-strafe &middot; stream feather-fall</div>`;

const KBM = [
  ['WASD', 'move (in air: strafe-steer, momentum kept)'], ['Space', 'jump'], ['C', 'slide'],
  ['E (hold)', 'SOURCE matter into orbit'], ['LMB', 'IMPULSE (aim down = launch yourself)'],
  ['RMB (hold)', 'CHANNEL stream · at ground + W = surf'], ['F / Wheel', 'FORM: sphere / wall / blade / wave'],
  ['Shift', 'REDIRECT window (catch projectiles)'], ['1 2 3', 'source material: earth / air / fire'],
  ['T', 'turrets on/off'], ['R', 'reset ring course'], ['Mouse', 'look / aim'],
];
const PADL = [
  ['LS', 'move'], ['RS', 'look / aim'], ['A', 'jump'], ['X', 'slide'],
  ['RB (hold)', 'SOURCE'], ['RT', 'IMPULSE (aim down = launch)'], ['LT (analog)', 'CHANNEL (flow rate)'],
  ['LB + RS flick', 'FORM (↑wall →blade ↓wave ←sphere) · LB tap cycles'], ['B', 'REDIRECT'],
  ['D↑ D← D→', 'earth / air / fire'], ['D↓', 'turrets on/off'], ['Y', 'reset ring course'], ['R3', 'level camera'],
];

const G = bootstrap({
  title: 'P3 · Universal Physics Verbs',
  tagline: 'Five tiny inputs. Strict physics. Find the techniques yourself.',
  concept, kbm: KBM, pad: PADL, pointerLock: true, crosshair: true,
  dummies: { positions: [
    new THREE.Vector3(0, 0, -10), new THREE.Vector3(-7, 0, -14), new THREE.Vector3(7, 0, -14),
    new THREE.Vector3(-14, 0, -4), new THREE.Vector3(15, 0, -6), new THREE.Vector3(-4, 0, -24), new THREE.Vector3(10, 0, 18),
  ] },
});
window.__G = G;
const { world, engine, input: I, fx, dust, rings, dummies, hud, sfx } = G;
const scene = G.scene;

const player = new Player(engine, world, { color: 0x4f8a5b, pos: new THREE.Vector3(0, 0.45, 10) });
player.accel = 0; player.airAccel = 0;          // movement is done here (momentum-preserving air control)
const cam = new ThirdPersonCam(G.camera, engine, { distance: 6, shoulder: 1.0, pitch: -0.15 });

const turrets = new Turrets(G);
const course = new RingCourse(G);
const pillars = new Pillars(scene);
const craters = new Craters(scene);

/* ============================== assets ============================== */
const geoEarth = new THREE.IcosahedronGeometry(0.44, 0);
const matEarth = new THREE.MeshStandardMaterial({ color: 0x9b7a55, roughness: 0.95, flatShading: true });
const geoFrag = new THREE.IcosahedronGeometry(0.17, 0);
const geoFire = new THREE.SphereGeometry(0.22, 10, 8);
const matFire = new THREE.MeshBasicMaterial({ color: 0xffb060, toneMapped: false });
const geoBolt = new THREE.SphereGeometry(0.28, 12, 10);
const matBolt = new THREE.MeshBasicMaterial({ color: 0xff5cf0, toneMapped: false });
const surfRocks = new SurfRocks(scene, new THREE.IcosahedronGeometry(0.38, 0), matEarth);

// control-sphere indicator + redirect bubble
const ctrlRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.018, 6, 72), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false }));
ctrlRing.rotation.x = Math.PI / 2; scene.add(ctrlRing);
const ctrlRing2 = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.012, 6, 72), ctrlRing.material);
scene.add(ctrlRing2);
const redirBubble = new THREE.Mesh(new THREE.IcosahedronGeometry(REDIR_RANGE, 2), new THREE.MeshBasicMaterial({ color: 0x7fe8ff, wireframe: true, transparent: true, opacity: 0, depthWrite: false }));
scene.add(redirBubble);

/* ============================== state ============================== */
const S = {
  element: 'earth', form: 0, stamina: 100, staminaDelay: 0,
  airSources: AIR_SOURCE_BUDGET, coyote: 0, slideT: 0, slideCd: 0, surfing: false, surfT: 0,
  srcAct: null, srcTimer: 0, redirT: 0, redirCd: 0, impulseCd: 0, streamAcc: 0,
  kick: 0, fovPunch: 0, slowmoUntil: 0, time: 0,
  launches: 0, airLaunches: 0, perfects: 0, redirects: 0, maxHeight: 0, hitsTaken: 0, turretKills: 0,
  bladeSpin: 0, wallPush: 0, lbT: -1, lbFlicked: false, toastGate: {}, channeling: false, hovering: false,
  aimFlags: '', lastWheel: 0,
};
G.p3 = S;
const matter = [];   // all Matter (player held / fired / volley, enemy bolts)
const frags = [];    // stream fragment bodies
const volleys = [];
const gusts = [];
G.p3.matter = matter; G.p3.player = player; G.p3.cam = cam; G.p3.turrets = turrets; G.p3.course = course; G.p3.volleys = volleys;

/* ============================== temps ============================== */
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _aim = new THREE.Vector3(), _aimPt = new THREE.Vector3(), _chest = new THREE.Vector3(), _wish = new THREE.Vector3();
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _tgt = new THREE.Vector3();
const _prevChest = new THREE.Vector3(0, 1.7, 10);
const UP = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Vector3();
const arrHeavy = [], arrFire = [], held = [];

/* ============================== helpers ============================== */
function gateToast(key, text, color, gap = 1.2) {
  if ((S.toastGate[key] || -9) + gap > S.time) return;
  S.toastGate[key] = S.time; hud.toast(text, color);
}
function surfaceBelow(p) { return engine.surfaceHeight(p.x, p.z, p.y + 0.05); }
function moveToward(vel, tx, tz, maxDelta) {
  const dx = tx - vel.x, dz = tz - vel.z, d = Math.hypot(dx, dz);
  if (d <= maxDelta || d < 1e-6) { vel.x = tx; vel.z = tz; } else { vel.x += dx / d * maxDelta; vel.z += dz / d * maxDelta; }
}
function shove(center, radius, strength) {
  for (const d of dummies.list) {
    if (d.dead > 0) continue;
    _v4.subVectors(d.pos, center); _v4.y = 0;
    const dist = _v4.length();
    if (dist > radius) continue;
    const k = (1 - dist / radius) * strength;
    _v4.normalize();
    d.vel.x += _v4.x * k; d.vel.z += _v4.z * k; d.vel.y += k * 0.5;
    d.tiltVel.x += _v4.z * k * 0.3; d.tiltVel.y -= _v4.x * k * 0.3;
  }
}
function juice(shake, kick, strong, weak, ms) {
  cam.shake(shake); S.kick += kick; I.rumble(strong, weak, ms);
}

function makeMatter(kind, pos, vel, o = {}) {
  const M = MAT[kind];
  let mesh = null;
  if (kind === 'earth') { mesh = new THREE.Mesh(geoEarth, matEarth); mesh.castShadow = true; }
  else if (kind === 'fire') mesh = new THREE.Mesh(geoFire, matFire);
  else if (kind === 'bolt') mesh = new THREE.Mesh(geoBolt, matBolt);
  if (mesh) { mesh.position.copy(pos); scene.add(mesh); }
  const body = world.add(new Body({
    pos, vel, radius: M.radius, mass: M.mass, restitution: 0.3, friction: 0.6,
    drag: kind === 'air' ? 1 : 0.02, gravityScale: 0, group: o.group ?? 1, mesh, life: o.life ?? Infinity,
  }));
  const m = {
    kind, body, mesh, state: o.state || 'held', owner: o.owner || 'player', stored: 0, perfect: false,
    frags: M.frags, age: 0, firedAt: -9, curve: new THREE.Vector3(), curveT: 0, dead: false, wasEnemy: false,
    burnout: kind === 'fire' ? 7 : Infinity, spin: matter.length * 0.37,
  };
  body.userData.m = m;
  matter.push(m);
  return m;
}
function kill(m) { if (!m.dead) { m.dead = true; m.body.alive = false; } }

world.onRemove((b) => {
  if (b.mesh) scene.remove(b.mesh);
  if (b.userData.m) b.userData.m.dead = true;
});

function emitFrag(kind, pos, dir, speed, inherit) {
  const M = MAT[kind];
  const mesh = (kind === 'earth' || kind === 'bolt') ? new THREE.Mesh(geoFrag, kind === 'bolt' ? matBolt : matEarth) : null;
  if (mesh) { mesh.position.copy(pos); scene.add(mesh); }
  const b = world.add(new Body({
    pos, vel: _v4.copy(dir).multiplyScalar(speed).addScaledVector(inherit, 0.6), radius: kind === 'fire' ? 0.22 : 0.16,
    mass: M.fragMass || 0.4, restitution: 0.2, drag: kind === 'fire' ? 1.2 : 0.02, gravityScale: kind === 'fire' ? -0.15 : 0.45,
    group: 1, mesh, life: kind === 'fire' ? 0.5 : 1.6, userData: { frag: kind },
  }));
  frags.push(b);
  return b;
}

/* ============================== aim ============================== */
function computeAim() {
  cam.aimDir(_aim);
  const o = G.camera.position;
  const hit = world.raycast(o, _aim, 90, { bodies: false });
  if (hit) _aimPt.copy(hit.point); else _aimPt.copy(o).addScaledVector(_aim, 90);
  // aim at dummies under the crosshair too (they aren't physics bodies)
  let best = hit ? hit.distance : 90;
  for (const d of dummies.list) {
    if (d.dead > 0) continue;
    dummies.center(d, _v1).sub(o);
    const tc = _v1.dot(_aim); if (tc < 0 || tc > best) continue;
    const d2 = _v1.lengthSq() - tc * tc;
    if (d2 < 0.6 * 0.6) { best = tc; _aimPt.copy(o).addScaledVector(_aim, tc); }
  }
  // never aim behind the shooter's chest
  player.chest(_chest);
}

/* ============================== held layout ============================== */
function slotTarget(i, n, out) {
  const form = FORMS[S.form];
  const feet = player.feet;
  cam.flatForward(_fwd); cam.flatRight(_right);
  if (form === 'SPHERE' || n === 0) {
    const a = S.time * 2.4 + (i / Math.max(1, n)) * Math.PI * 2;
    // orbit centre nudged forward so the far side doesn't swing into the camera
    out.set(_chest.x + _fwd.x * 0.5 + Math.cos(a) * 1.55, _chest.y + 0.1 + Math.sin(a * 2 + i) * 0.22, _chest.z + _fwd.z * 0.5 + Math.sin(a) * 1.55);
  } else if (form === 'WALL') {
    const pitch = Math.max(-0.35, Math.min(0.35, cam.pitch));
    const fwd = _v3.copy(_fwd).multiplyScalar(Math.cos(pitch)); fwd.y = Math.sin(pitch);
    const up = _v2.crossVectors(_right, fwd);
    const cols = Math.min(4, n), rows = Math.ceil(n / 4);
    const r = Math.floor(i / 4), c = i % 4;
    const inRow = r === rows - 1 ? n - r * 4 : cols;
    const x = (c - (inRow - 1) / 2) * 0.86, y = ((rows - 1) / 2 - r) * 0.86;
    const dist = 2.3 + S.wallPush * 2.6;
    out.copy(_chest).addScaledVector(fwd, dist).addScaledVector(_right, x).addScaledVector(up, y + 0.05);
  } else if (form === 'BLADE') {
    const x = (i - (n - 1) / 2) * 0.62;
    const s = S.bladeSpin;
    out.copy(_chest).addScaledVector(_fwd, 1.7).addScaledVector(_right, x * Math.cos(s)).addScaledVector(UP, x * Math.sin(s) - 0.1);
  } else { // WAVE
    const yaw = Math.atan2(-_fwd.x, -_fwd.z) + (i - (n - 1) / 2) * 0.34;
    const surf = surfaceBelow(_v2.copy(feet).setY(feet.y + 0.3));
    out.set(feet.x - Math.sin(yaw) * 2.6, Math.max(surf, feet.y - 0.6) + 0.45 + Math.max(0, Math.sin(S.time * 7 - i * 0.9)) * 0.35, feet.z - Math.cos(yaw) * 2.6);
  }
  return out;
}

function updateHeld(dt) {
  const n = held.length;
  const form = FORMS[S.form];
  const K = form === 'WALL' ? 240 : form === 'BLADE' ? 200 : 110, C = form === 'SPHERE' ? 16 : 24;
  const pv = player.vel;
  for (let i = 0; i < n; i++) {
    const m = held[i];
    if (m.dead) continue;
    slotTarget(i, n, _tgt);
    const b = m.body;
    _v1.subVectors(_tgt, b.pos).multiplyScalar(K);
    _v1.x += (pv.x - b.vel.x) * C; _v1.y += (pv.y - b.vel.y) * C; _v1.z += (pv.z - b.vel.z) * C;
    b.force.addScaledVector(_v1, b.mass);
    // far away (e.g. left behind after a huge launch): pull harder
    const far = b.pos.distanceTo(_tgt);
    if (far > 8) b.pos.lerp(_tgt, Math.min(1, dt * 4));
    m.age += dt;
    if (m.mesh) {
      m.mesh.rotation.x += dt * (1.2 + (i % 3)); m.mesh.rotation.y += dt * 0.9;
      const s = m.stored > 0 ? 1 + Math.sin(S.time * 18) * 0.18 : 1;
      m.mesh.scale.setScalar(s * (m.kind === 'earth' ? 0.45 + 0.55 * m.frags / MAT.earth.frags : 1));
    }
    // per-kind ambient vfx
    if (m.kind === 'air') {
      const a = S.time * 9 + i * 2;
      _v2.set(b.pos.x + Math.cos(a) * 0.4, b.pos.y + Math.sin(a * 1.3) * 0.25, b.pos.z + Math.sin(a) * 0.4);
      dust.emit({ pos: _v2, vel: _v3.set(-Math.sin(a) * 1.5, 0.3, Math.cos(a) * 1.5).add(b.vel), color: 0xffffff, size: 0.22, life: 0.35, alpha: 0.5, drag: 2 });
    } else if (m.kind === 'fire') {
      fx.emit({ pos: b.pos, vel: _v2.set(0, 1.6, 0).add(b.vel), color: 0xff7a2a, size: 0.55, life: 0.25, grow: 0.3, drag: 3 });
      if (m.age > m.burnout) { fx.burst(b.pos, 8, { color: 0xff9a40, size: 0.4, life: 0.4, spread: 2 }); kill(m); }
    } else if (m.kind === 'bolt' || m.stored > 0) {
      fx.emit({ pos: b.pos, vel: b.vel, color: 0xff5cf0, size: 0.5, life: 0.18, drag: 4 });
    }
  }
}

/* ============================== SOURCE ============================== */
function findRipPoint(out, outN) {
  const feet = player.feet;
  const surf = surfaceBelow(feet);
  if (_aim.y < -0.55) { // looking down: under your feet
    cam.flatForward(_v1);
    out.set(feet.x + _v1.x * 0.8, 0, feet.z + _v1.z * 0.8);
    out.y = engine.surfaceHeight(out.x, out.z, feet.y + 0.05);
    outN.set(0, 1, 0);
    return feet.y - out.y <= 12;
  }
  const hit = world.raycast(G.camera.position, _aim, 60, { bodies: false });
  if (hit && hit.point.distanceTo(_chest) <= 12) { out.copy(hit.point); outN.copy(hit.normal); return true; }
  // fallback: the ground directly below you
  out.set(feet.x, surf, feet.z); outN.set(0, 1, 0);
  return feet.y - surf <= 12;
}

function trySource() {
  const el = S.element;
  if (el === 'earth') {
    if (!findRipPoint(_v2, _v3)) { gateToast('noearth', 'No earth within 12 m', '#ffb38a'); return false; }
    const start = _v1.copy(_v2).addScaledVector(_v3, 0.45);
    const vel = _v4.subVectors(_chest, start).normalize().multiplyScalar(5).addScaledVector(_v3, 7);
    makeMatter('earth', start, vel);
    craters.spawn(_v2, _v3, 1);
    dust.burst(_v2, 14, { color: 0x8a7458, size: 0.7, life: 0.8, spread: 3.5, upBias: 1.2, gravity: -6, drag: 2 });
    sfx.play('crack', { vol: 0.5, pitch: 0.7 });
    juice(0.05, 0, 0.25, 0.35, 70);
    player.setArmTarget('L', _v2);
    return true;
  }
  if (el === 'air') {
    const k = held.length;
    const a = k * 2.1;
    makeMatter('air', _v1.set(_chest.x + Math.cos(a) * 0.8, _chest.y, _chest.z + Math.sin(a) * 0.8), player.vel);
    dust.burst(_chest, 10, { color: 0xffffff, size: 0.35, life: 0.4, spread: 3, alpha: 0.6 });
    sfx.play('whoosh', { vol: 0.25, pitch: 1.6 });
    I.rumble(0.05, 0.2, 40);
    return true;
  }
  if (el === 'fire') {
    if (S.stamina < MAT.fire.cost) { gateToast('nostam', 'Out of stamina', '#ff9a6a'); return false; }
    S.stamina -= MAT.fire.cost; S.staminaDelay = 0.7;
    player.hand('R', _v1);
    makeMatter('fire', _v1, player.vel);
    fx.burst(_v1, 12, { color: 0xff8a3a, size: 0.5, life: 0.35, spread: 2.5 });
    sfx.play('fire', { vol: 0.35, pitch: 1.4 });
    I.rumble(0.05, 0.25, 40);
    return true;
  }
  return false;
}

function updateSource(dt, grounded) {
  const pressed = I.keyPressed('KeyE') || I.btnPressed(PAD.RB);
  const down = I.key('KeyE') || I.btn(PAD.RB);
  if (pressed) { S.srcAct = { charged: false, airCount: 0 }; S.srcTimer = 0; }
  if (!down) { if (S.srcAct) { S.srcAct = null; player.setArmTarget('L', null); } return; }
  if (!S.srcAct) return;
  S.srcTimer -= dt;
  if (S.srcTimer > 0 || held.length >= CAP) return;
  const act = S.srcAct;
  if (!grounded) {
    if (!act.charged && S.airSources <= 0) { gateToast('budget', 'Air-source budget spent — touch ground', '#9fe3ff'); return; }
    if (act.airCount >= MAT[S.element].perAct) return;
  }
  if (trySource()) {
    if (!grounded) { if (!act.charged) { act.charged = true; S.airSources--; } act.airCount++; }
    S.srcTimer = MAT[S.element].rate;
  } else S.srcTimer = 0.3;
}

/* ============================== IMPULSE ============================== */
function recoil(dir, amount) {
  player.vel.addScaledVector(dir, -Math.min(4, amount));
}

function fireItem(m, dir, speed, mv) {
  const M = MAT[m.kind];
  cam.flatRight(_right);
  const b = m.body;
  if (m.kind === 'air') { spawnGust(b.pos, dir, 1); kill(m); return; }
  b.vel.copy(dir).multiplyScalar(speed).addScaledVector(player.vel, 0.6);
  b.gravityScale = M.grav; b.life = b.age + M.life;
  m.state = 'fired'; m.firedAt = S.time; m.stored = 0; m.perfect = false;
  m.curve.copy(_right).multiplyScalar(mv.x * 16); m.curveT = 0.6;
  recoil(dir, M.mass * speed / 70 * 0.8);
}

function pickClosestToAim(list) {
  let best = null, bd = Infinity;
  const o = G.camera.position;
  for (const m of list) {
    _v1.subVectors(m.body.pos, o);
    const t = _v1.dot(_aim);
    const d2 = _v1.lengthSq() - t * t + (t < 0 ? 100 : 0);
    if (d2 < bd) { bd = d2; best = m; }
  }
  return best;
}

function shotDir(from, mv, out) {
  out.subVectors(_aimPt, from);
  if (out.lengthSq() < 4) out.copy(_aim); // aim point too close: use camera direction
  out.normalize();
  cam.flatRight(_right);
  out.addScaledVector(_right, mv.x * 0.15).normalize();
  return out;
}

function doImpulse(mv) {
  const steep = -_aim.y;
  if (held.length === 0) { airPuff(); return; }
  if (steep > 0.55) { doLaunch(mv); return; }
  const stored = held.filter(m => m.stored > 0);
  const form = FORMS[S.form];
  if (stored.length || form === 'SPHERE') {
    const m = pickClosestToAim(stored.length ? stored : held);
    const M = MAT[m.kind];
    const sp = Math.min(115, M.impulse + m.stored);
    const wasStored = m.stored > 0, wasPerfect = m.perfect;
    const dir = shotDir(m.body.pos, mv, _v2);
    fireItem(m, dir, sp, mv);
    impulseFx(m.body.pos, dir, m.kind, sp);
    if (wasStored) {
      floatText(m.body.pos, `${Math.round(sp)} m/s`, { color: wasPerfect ? '#ffd36a' : '#9fe3ff', size: 18 });
      cam.shake(0.18);
    }
    return;
  }
  // WALL / BLADE / WAVE: the whole formation goes
  const airs = held.filter(m => m.kind === 'air');
  const solids = held.filter(m => m.kind !== 'air');
  if (airs.length) {
    const dir = shotDir(_chest, mv, _v2);
    spawnGust(_chest, dir, 0.8 + airs.length * 0.35, form === 'WAVE' ? 3.4 : 2.6);
    airs.forEach(kill);
    impulseFx(_chest, dir, 'air', 40);
  }
  if (solids.length) makeVolley(form === 'WALL' ? 'slab' : form === 'BLADE' ? 'disc' : 'wave', solids, mv);
}

function impulseFx(pos, dir, kind, speed) {
  const col = kind === 'earth' ? 0xc8a070 : kind === 'fire' ? 0xff8a3a : kind === 'bolt' ? 0xff5cf0 : 0xffffff;
  rings.spawn(_v1.copy(pos).addScaledVector(dir, 0.5), { color: col, maxRadius: 1.2, life: 0.18, normal: dir, opacity: 0.6 });
  const P = kind === 'earth' ? dust : fx;
  P.burst(pos, 8, { color: col, size: 0.35, life: 0.3, spread: 3, vel: _v1.copy(dir).multiplyScalar(6), drag: 4 });
  if (kind === 'earth') sfx.play('thud', { vol: 0.55, pitch: 1.2 });
  else if (kind === 'fire') sfx.play('fire', { vol: 0.6, pitch: 1.6 });
  else if (kind === 'bolt') sfx.play('zap', { vol: 0.5, pitch: 0.8 });
  else sfx.play('whoosh', { vol: 0.6, pitch: 1.2 });
  sfx.play('whoosh', { vol: 0.25, pitch: 0.8 + speed / 60 });
  juice(0.1, 0.035, 0.35, 0.55, 90);
  player.setArmTarget('R', _aimPt);
  S.armT = 0.35;
}

function airPuff() {
  spawnGust(_chest, _v2.copy(_aim), 0.35, 1.6);
  dust.burst(_v1.copy(_chest).addScaledVector(_aim, 1), 8, { color: 0xffffff, size: 0.3, life: 0.3, spread: 2, alpha: 0.5, vel: _v3.copy(_aim).multiplyScalar(8) });
  sfx.play('whoosh', { vol: 0.35, pitch: 1.5 });
  juice(0.03, 0.012, 0.1, 0.2, 50);
  player.setArmTarget('R', _aimPt); S.armT = 0.3;
}

function doLaunch(mv) {
  const form = FORMS[S.form];
  let items, L;
  if (form === 'WALL' && held.length > 1) {
    items = held.slice();
    L = Math.min(30, 16 + 2.2 * (items.length - 1));
  } else {
    const it = held.find(m => m.kind === 'earth' && m.stored === 0) || held.find(m => m.stored === 0) || held[0];
    items = [it];
    L = MAT[it.kind].launch + it.stored * 0.12;
  }
  const kind = items.some(m => m.kind === 'earth') ? 'earth' : items[0].kind;
  const feet = player.feet;
  const surf = surfaceBelow(feet);
  const h = feet.y - surf;
  const nearGround = h < 3.5;
  if (kind === 'earth' && !nearGround) L *= 0.72;   // no ground to shove against: pure recoil
  const wasGrounded = player.grounded || S.coyote > 0;
  // launch vector: true recoil (-aim) + WASD steering
  cam.moveDir(mv, _wish);
  _v1.copy(_aim).multiplyScalar(-L);
  _v1.x += _wish.x * L * 0.4; _v1.z += _wish.z * L * 0.4;
  const b = player.body;
  b.vel.y = Math.max(b.vel.y, 0) + _v1.y; b.vel.x += _v1.x; b.vel.z += _v1.z;
  b.grounded = false; S.coyote = 0; S.slideT = 0;
  // the matter goes down
  items.forEach((m, k) => {
    if (m.kind === 'air' || m.kind === 'fire') { kill(m); return; }
    const a = k * 2.4;
    m.body.pos.set(feet.x + Math.cos(a) * 0.5 * Math.min(1, k), feet.y + 0.3, feet.z + Math.sin(a) * 0.5 * Math.min(1, k));
    m.body.vel.copy(_aim).multiplyScalar(45);
    m.body.gravityScale = 1; m.body.life = m.body.age + 3;
    m.state = 'fired'; m.firedAt = S.time; m.stored = 0; m.launchShot = true;
  });
  S.launches++; if (!wasGrounded) S.airLaunches++;
  // feel
  const big = items.length > 1;
  if (kind === 'earth') {
    if (nearGround) {
      _v2.set(feet.x, surf, feet.z);
      pillars.spawn(feet.x, surf, feet.z, Math.min(h + 0.6, 1.2 + L * 0.05));
      rings.spawn(_v3.set(feet.x, surf + 0.05, feet.z), { color: 0xd8c09a, maxRadius: 3 + L * 0.18, life: 0.45, opacity: 0.8 });
      craters.spawn(_v2, UP, 1.4 + (big ? 1 : 0));
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        dust.emit({ pos: _v3.set(feet.x + Math.cos(a) * 0.6, surf + 0.2, feet.z + Math.sin(a) * 0.6), vel: _v4.set(Math.cos(a) * (7 + L * 0.2), 1.2, Math.sin(a) * (7 + L * 0.2)), color: 0x9c8466, size: 1.1, life: 0.9, drag: 3, grow: 2, alpha: 0.75 });
      }
      shove(_v2, 3.2, 7); // shockwave shoves nearby dummies
    } else dust.burst(feet, 16, { color: 0x9c8466, size: 0.8, life: 0.6, spread: 4, drag: 3 });
    sfx.play('thud', { vol: 1, pitch: big ? 0.45 : 0.65 });
    sfx.play('crack', { vol: 0.6, pitch: 0.5 });
  } else if (kind === 'air') {
    rings.spawn(_v3.copy(feet), { color: 0xffffff, maxRadius: 3.5, life: 0.35, opacity: 0.7 });
    dust.burst(feet, 22, { color: 0xffffff, size: 0.5, life: 0.5, spread: 6, alpha: 0.6, vel: _v4.set(0, -6, 0) });
    sfx.play('whoosh', { vol: 0.9, pitch: 0.7 });
  } else {
    fx.burst(feet, 40, { color: 0xff7a2a, size: 0.9, life: 0.5, spread: 5, vel: _v4.set(0, -8, 0), drag: 2 });
    sfx.play('fire', { vol: 1, pitch: 0.7 });
  }
  juice(0.3 + L * 0.008, -0.06, 0.95, 0.6, 220);
  S.fovPunch += 6;
  if (big) gateToast('mega', `MEGA LAUNCH ×${items.length}`, '#ffb347', 0.3);
  player.setArmTarget('R', feet); player.setArmTarget('L', feet); S.armT = 0.4;
}

/* ============================== volleys (WALL / BLADE / WAVE impulse) ============================== */
function makeVolley(type, items, mv) {
  const n = items.length;
  cam.flatRight(_right); cam.flatForward(_fwd);
  const center = new THREE.Vector3();
  items.forEach(m => center.add(m.body.pos)); center.multiplyScalar(1 / n);
  const dir = new THREE.Vector3();
  if (type === 'wave') {
    dir.copy(_fwd).addScaledVector(_right, mv.x * 0.15).normalize();
    center.copy(player.feet).addScaledVector(dir, 2.2); center.y = surfaceBelow(_v1.copy(center).setY(player.feet.y + 0.5));
  } else shotDir(center, mv, dir);
  if (type === 'disc') { dir.y = Math.max(dir.y, -0.08); dir.normalize(); }
  const right = new THREE.Vector3().crossVectors(dir, UP); if (right.lengthSq() < 1e-4) right.copy(_right); right.normalize();
  const flat = new THREE.Vector3(dir.x, 0, dir.z); if (flat.lengthSq() < 1e-4) flat.copy(_fwd); flat.normalize();
  const up = new THREE.Vector3().crossVectors(right, dir).normalize();
  const speed = type === 'slab' ? 22 : type === 'disc' ? 30 : 18;
  const vel = dir.clone().multiplyScalar(speed);
  if (type === 'wave') { vel.x += player.vel.x * 0.6; vel.z += player.vel.z * 0.6; }
  else vel.addScaledVector(player.vel, 0.6);
  const members = items.map((m, i) => {
    let ox = 0, oy = 0, oz = 0;
    if (type === 'slab') {
      const cols = Math.min(4, n), rows = Math.ceil(n / 4), r = Math.floor(i / 4), c = i % 4;
      const inRow = r === rows - 1 ? n - r * 4 : cols;
      ox = (c - (inRow - 1) / 2) * 0.86; oy = ((rows - 1) / 2 - r) * 0.86;
    } else if (type === 'disc') ox = (i - (n - 1) / 2) * 0.62;
    else { ox = (i - (n - 1) / 2) * 0.8; oz = -ox * ox * 0.12; }
    m.state = 'volley'; m.firedAt = S.time; m.stored = 0; m.body.gravityScale = 0;
    return { m, ox, oy, oz, ph: i * 0.9 };
  });
  const v = {
    type, members, center, vel, dir, flat, right, up, angle: 0, omega: type === 'disc' ? 15 : 0, age: 0,
    life: type === 'slab' ? 0.9 : type === 'disc' ? 1.5 : 1.3, curve: _right.clone().multiplyScalar(mv.x * 14), curveT: 0.6,
    hit: new Set(), halfW: (n - 1) / 2 * 0.8 + 0.6,
  };
  volleys.push(v);
  recoil(dir, Math.min(4, n * 0.5));
  impulseFx(center, dir, 'earth', speed);
  if (type === 'disc') { sfx.play('whoosh', { vol: 0.8, pitch: 0.6 }); gateToast('disc', 'BLADE DISC', '#ffe2a8', 0.5); }
  if (type === 'wave') sfx.play('thud', { vol: 0.8, pitch: 0.5 });
  if (type === 'slab') sfx.play('thud', { vol: 0.9, pitch: 0.55 });
}

function releaseVolley(v) {
  for (const mm of v.members) {
    const m = mm.m;
    if (m.dead || m.state !== 'volley') continue;
    m.state = 'fired'; m.body.gravityScale = MAT[m.kind].grav || 0.35; m.body.life = m.body.age + 3;
  }
}

function updateVolleys(dt) {
  for (let k = volleys.length - 1; k >= 0; k--) {
    const v = volleys[k];
    v.age += dt;
    if (v.curveT > 0) { v.curveT -= dt; v.vel.addScaledVector(v.curve, dt); }
    v.center.addScaledVector(v.vel, dt);
    v.angle += v.omega * dt;
    let end = v.age > v.life;
    if (v.type === 'disc' && v.center.y < 0.5) { v.center.y = 0.5; if (v.vel.y < 0) v.vel.y = 0; }
    if (v.type === 'wave') {
      v.center.y = surfaceBelow(_v1.copy(v.center).setY(v.center.y + 1.2));
      if (v.age % 0.04 < dt) dust.burst(v.center, 4, { color: 0x9c8466, size: 0.9, life: 0.7, spread: 3, upBias: 1, drag: 3, jitter: v.halfW * 2 });
    }
    // crash into boxes / arena edge
    for (const bx of engine.boxes) {
      if (v.center.x > bx.min.x && v.center.x < bx.max.x && v.center.z > bx.min.z && v.center.z < bx.max.z && v.center.y < bx.max.y + (v.type === 'wave' ? 0 : -0.01) && v.center.y > bx.min.y - 0.2) end = true;
    }
    if (Math.hypot(v.center.x, v.center.z) > engine.arenaRadius - 1) end = true;
    let alive = 0;
    const ca = Math.cos(v.angle), sa = Math.sin(v.angle);
    for (const mm of v.members) {
      const m = mm.m;
      if (m.dead || m.state !== 'volley') continue;
      alive++;
      if (v.type === 'disc') {
        // flat horizontal spin (right & flat-forward plane): the disc cuts sideways
        _tgt.copy(v.center).addScaledVector(v.right, mm.ox * ca).addScaledVector(v.flat, mm.ox * sa);
      } else if (v.type === 'wave') {
        const hump = Math.max(0, Math.sin(v.age * 12 - mm.ph)) * 1.1;
        _tgt.copy(v.center).addScaledVector(v.right, mm.ox).addScaledVector(v.dir, mm.oz);
        _tgt.y = v.center.y + 0.45 + hump;
      } else {
        _tgt.copy(v.center).addScaledVector(v.right, mm.ox).addScaledVector(v.up, mm.oy);
      }
      const b = m.body;
      b.vel.copy(v.vel).addScaledVector(_v1.subVectors(_tgt, b.pos), 20);
      if (m.mesh) { m.mesh.rotation.y += dt * (v.type === 'disc' ? 15 : 3); }
    }
    if (v.type === 'wave') {
      for (const d of dummies.list) {
        if (d.dead > 0 || v.hit.has(d)) continue;
        _v1.subVectors(d.pos, v.center);
        const along = _v1.dot(v.dir), lat = _v1.dot(v.right);
        if (Math.abs(along) < 1.4 && Math.abs(lat) < v.halfW && d.pos.y < v.center.y + 1.5) {
          v.hit.add(d);
          _v2.copy(v.dir).multiplyScalar(4).addScaledVector(UP, 11).multiplyScalar(60);
          dummies.hit(d, _v2, 8 + 2 * v.members.length);
          d.vel.y = Math.max(d.vel.y, 11);
          sfx.play('crack', { vol: 0.7, pitch: 0.8 });
          juice(0.12, 0, 0.4, 0.3, 80);
          floatText(_v3.copy(d.pos).setY(d.pos.y + 2.6), 'LIFT', { color: '#ffe2a8', size: 16 });
        }
      }
    }
    if (end || alive === 0) { releaseVolley(v); volleys.splice(k, 1); }
  }
}

/* ============================== gusts (air impulse) ============================== */
function spawnGust(pos, dir, str, radius = 1.8) {
  gusts.push({ pos: pos.clone(), dir: dir.clone().normalize(), speed: 40, age: 0, life: 0.38, str, radius, hit: new Set() });
  recoil(dir, 1.2 * str);
}
function updateGusts(dt) {
  for (let k = gusts.length - 1; k >= 0; k--) {
    const g = gusts[k];
    g.age += dt; g.pos.addScaledVector(g.dir, g.speed * dt);
    for (let i = 0; i < 3; i++) dust.emit({ pos: _v1.copy(g.pos).addScaledVector(_v2.set(Math.sin(g.age * 40 + i * 2), Math.cos(g.age * 33 + i), Math.sin(g.age * 27 + i * 3)), g.radius * 0.6), vel: _v3.copy(g.dir).multiplyScalar(g.speed * 0.3), color: 0xffffff, size: 0.4 * g.radius, life: 0.3, alpha: 0.45, drag: 3 });
    for (const d of dummies.list) {
      if (d.dead > 0 || g.hit.has(d)) continue;
      if (dummies.center(d, _v1).distanceTo(g.pos) < g.radius + 0.6) {
        g.hit.add(d);
        d.vel.addScaledVector(g.dir, 16 * g.str); d.vel.y += 6 * g.str;
        d.tiltVel.x += g.dir.z * 4 * g.str; d.tiltVel.y -= g.dir.x * 4 * g.str;
        d.flash = 0.1;
        if (g.str > 0.5) floatText(_v1, 'WHOOSH', { color: '#e8f6ff', size: 14 });
      }
    }
    for (const b of world.bodies) {
      if (!b.alive || b.userData.player) continue;
      const m = b.userData.m;
      if (m && m.state === 'held') continue;
      const r = g.radius + b.radius;
      if (b.pos.distanceToSquared(g.pos) < r * r) b.vel.addScaledVector(g.dir, 60 * g.str * dt / Math.max(0.3, b.mass * 0.5));
    }
    if (g.age > g.life) gusts.splice(k, 1);
  }
}

/* ============================== CHANNEL ============================== */
function drainTarget(kindPref) {
  for (const m of held) if (!m.dead && m.stored === 0 && (!kindPref || m.kind === kindPref)) return m;
  return null;
}
function updateChannel(dt, flow, mv) {
  S.hovering = false;
  const form = FORMS[S.form];
  if (!S.channeling || S.surfing) {
    S.wallPush = Math.max(0, S.wallPush - dt * 4);
    return;
  }
  // WALL: bulldoze forward / BLADE: buzzsaw — they don't consume matter
  if (form === 'WALL' && held.length) {
    S.wallPush = Math.min(1, S.wallPush + dt * 3 * flow);
    cam.flatForward(_fwd);
    _v1.set(0, 0, 0); held.forEach(m => _v1.add(m.body.pos)); _v1.multiplyScalar(1 / held.length);
    dummies.push(_v1, 1.8, _v2.copy(_fwd).multiplyScalar(26 * flow * dt).setY(2 * dt));
    if (Math.random() < dt * 20) dust.emit({ pos: _v1, vel: _v3.copy(_fwd).multiplyScalar(5), color: 0x9c8466, size: 0.6, life: 0.5, drag: 3 });
    return;
  }
  S.wallPush = Math.max(0, S.wallPush - dt * 4);
  if (form === 'BLADE' && held.length) {
    S.bladeSpin += dt * 20 * flow;
    if (Math.random() < dt * 30) { const m = held[(Math.random() * held.length) | 0]; fx.emit({ pos: m.body.pos, vel: _v3.copy(m.body.vel).multiplyScalar(0.3), color: 0xffd08a, size: 0.25, life: 0.2 }); }
    return;
  }
  // hover: air matter + aiming down
  const airM = drainTarget('air');
  if (airM && _aim.y < -0.45) {
    S.hovering = true;
    const b = player.body;
    const want = 30 * flow;
    if (b.vel.y < 3.5) b.vel.y += want * dt;
    airM.frags -= dt * 0.9 * flow;           // ~1.1 s of hover per pocket at full flow
    if (airM.frags <= 0) kill(airM);
    for (let i = 0; i < 3; i++) dust.emit({ pos: _v1.copy(player.feet).add(_v2.set(Math.sin(S.time * 30 + i * 2) * 0.4, 0, Math.cos(S.time * 30 + i * 2) * 0.4)), vel: _v3.set(0, -12, 0), color: 0xffffff, size: 0.5, life: 0.35, alpha: 0.5, drag: 1 });
    return;
  }
  // stream
  let m = drainTarget(null);
  let kind = m ? m.kind : (S.element === 'fire' && S.stamina > 1 ? 'fire' : null);
  if (!kind) {
    if (S.time % 0.08 < dt) dust.emit({ pos: _v1.copy(_chest).addScaledVector(_aim, 1.2), vel: _v3.copy(_aim).multiplyScalar(6), color: 0xffffff, size: 0.3, life: 0.25, alpha: 0.35 });
    gateToast('nochan', 'Nothing to channel — SOURCE first', '#cccccc', 2.5);
    return;
  }
  if (kind === 'air') {
    // continuous wind cone
    for (let s = 2; s <= 12; s += 2.5) {
      _v1.copy(_chest).addScaledVector(_aim, s);
      dummies.push(_v1, 1.2 + s * 0.08, _v2.copy(_aim).multiplyScalar(22 * flow * dt));
      dust.emit({ pos: _v1, vel: _v3.copy(_aim).multiplyScalar(14), color: 0xffffff, size: 0.45, life: 0.25, alpha: 0.35, drag: 2 });
    }
    for (const b of world.bodies) {
      const mm = b.userData.m;
      if (!b.alive || b.userData.player || (mm && mm.state === 'held')) continue;
      _v1.subVectors(b.pos, _chest); const t = _v1.dot(_aim);
      if (t < 0 || t > 12) continue;
      if (_v1.lengthSq() - t * t < 2.5) b.vel.addScaledVector(_aim, 30 * flow * dt);
    }
    recoil(_aim, 4 * flow * dt);
    m.frags -= dt * 0.8 * flow; if (m.frags <= 0) kill(m);
    return;
  }
  const rate = (kind === 'fire' ? 22 : 14) * flow;
  S.streamAcc += rate * dt;
  while (S.streamAcc >= 1) {
    S.streamAcc -= 1;
    const src = m ? m.body.pos : player.hand('R', _v3);
    const dir = shotDir(src, mv, _v2);
    if (form === 'WAVE') { dir.y = Math.min(dir.y, -0.08); dir.normalize(); }
    const M = MAT[kind];
    emitFrag(kind, src, dir, M.fragSpeed, player.vel);
    recoil(dir, (M.fragMass * M.fragSpeed) / 70 * 0.9);
    if (m) { m.frags--; if (m.frags <= 0) { (kind === 'earth' ? dust : fx).burst(m.body.pos, 5, { color: kind === 'earth' ? 0x9c8466 : 0xff8a3a, size: 0.4, life: 0.3, spread: 2 }); kill(m); m = drainTarget(null); if (m) kind = m.kind; else if (!(S.element === 'fire' && S.stamina > 1)) break; } }
    else { S.stamina -= 2.2; S.staminaDelay = 0.7; }
    if (kind === 'earth' || kind === 'bolt') sfx.play('hit', { vol: 0.18, pitch: 1.6, minGap: 0.05 });
    cam.shake(0.012); S.kick += 0.004;
  }
  I.rumble(0.08 * flow, 0.25 * flow, 50);
  player.setArmTarget('R', _aimPt); player.setArmTarget('L', _aimPt); S.armT = 0.2;
}

/* ============================== REDIRECT ============================== */
function updateRedirect(dt) {
  if ((I.keyPressed('ShiftLeft') || I.keyPressed('ShiftRight') || I.btnPressed(PAD.B)) && S.redirCd <= 0) {
    S.redirT = REDIR_WINDOW; S.redirCd = REDIR_WINDOW + REDIR_CD;
    sfx.play('whoosh', { vol: 0.35, pitch: 2.2 });
    player.setArmTarget('L', _v1.copy(_chest).addScaledVector(_aim, 2).setY(_chest.y + 0.6));
    player.setArmTarget('R', _v1.copy(_chest).addScaledVector(_aim, 2).setY(_chest.y - 0.2)); S.armT = 0.35;
  }
  if (S.redirCd > 0) S.redirCd -= dt;
  if (S.redirT <= 0) return;
  S.redirT -= dt;
  const pv = player.vel;
  for (const m of matter) {
    if (m.dead) continue;
    const enemy = m.owner === 'enemy';
    const own = m.owner === 'player' && (m.state === 'fired' || m.state === 'volley') && S.time - m.firedAt > 0.18 && !m.launchShot;
    if (!enemy && !own) continue;
    const b = m.body;
    _v1.subVectors(b.pos, _chest);
    const d = _v1.length();
    if (d > REDIR_RANGE) continue;
    _v2.subVectors(b.vel, pv);
    const closing = -_v2.dot(_v1) / Math.max(1e-3, d);
    const tti = (d - 0.6) / Math.max(0.1, closing);
    const perfect = closing > 2 && tti < PERFECT_TTI;
    capture(m, perfect, b.vel.length());
  }
}
function capture(m, perfect, speed) {
  const wasEnemy = m.owner === 'enemy';
  // a captured volley member breaks its formation
  if (m.state === 'volley') for (const v of volleys) if (v.members.some(mm => mm.m === m)) { v.members = v.members.filter(mm => mm.m !== m); }
  m.state = 'held'; m.owner = 'player'; m.wasEnemy = wasEnemy || m.wasEnemy; m.launchShot = false;
  m.body.group = 1; m.body.gravityScale = 0; m.body.life = Infinity;
  m.stored = Math.min(70, speed * (perfect ? PERFECT_MULT : 1)); m.perfect = perfect;
  m.age = 0; m.burnout = m.kind === 'fire' ? 7 : Infinity;
  S.redirects++;
  const col = perfect ? 0xffd36a : 0x7fe8ff;
  rings.spawn(m.body.pos, { color: col, maxRadius: perfect ? 2.6 : 1.4, life: 0.3, normal: _v1.subVectors(m.body.pos, _chest).normalize(), opacity: 0.9 });
  fx.burst(m.body.pos, perfect ? 30 : 12, { color: col, size: 0.35, life: 0.4, spread: perfect ? 7 : 4 });
  if (perfect) {
    S.perfects++;
    G.hitStop = 0.09; S.slowmoUntil = performance.now() + 320;
    hud.toast(wasEnemy ? 'PERFECT REDIRECT' : 'PERFECT BEND', '#ffd36a');
    sfx.play('ice', { vol: 0.8, pitch: 0.8 }); sfx.play('zap', { vol: 0.5, pitch: 1.4 });
    juice(0.3, 0.02, 0.9, 0.9, 200);
  } else {
    gateToast('redir', wasEnemy ? 'CAUGHT' : 'BEND', '#7fe8ff', 0.25);
    sfx.play('ice', { vol: 0.4, pitch: 1.3 });
    juice(0.1, 0.01, 0.4, 0.5, 90);
  }
  floatText(m.body.pos, `${Math.round(m.stored)} m/s stored`, { color: perfect ? '#ffd36a' : '#9fe3ff', size: 14 });
}

/* ============================== turrets ============================== */
function spawnBolt(pos, dir) {
  const m = makeMatter('bolt', pos, _v4.copy(dir).multiplyScalar(16), { owner: 'enemy', state: 'enemy', group: 2, life: 6 });
  m.firedAt = S.time;
  sfx.play('zap', { vol: 0.3, pitch: 0.5 });
  fx.burst(pos, 10, { color: 0xff5cf0, size: 0.4, life: 0.3, spread: 3 });
}

/* ============================== collisions ============================== */
world.onStatic((b, speed) => {
  if (b.userData.frag) {
    if (b.userData.frag === 'fire') fx.burst(b.pos, 3, { color: 0xff7a2a, size: 0.4, life: 0.3, spread: 1.5 });
    else if (speed > 6) dust.burst(b.pos, 2, { color: 0x8a7458, size: 0.4, life: 0.4, spread: 1.5 });
    b.alive = false; return;
  }
  const m = b.userData.m; if (!m) return;
  if (m.owner === 'enemy') { fx.burst(b.pos, 14, { color: 0xff5cf0, size: 0.35, life: 0.35, spread: 4 }); kill(m); return; }
  if (m.state !== 'fired') return;
  if (m.kind === 'earth' && speed > 10) {
    dust.burst(b.pos, m.launchShot ? 6 : 12, { color: 0x8a7458, size: 0.7, life: 0.7, spread: 4, upBias: 1, gravity: -8, drag: 2 });
    if (!m.launchShot) sfx.play('crack', { vol: 0.4, pitch: 0.6 + Math.random() * 0.1 });
    kill(m);
  } else if (m.kind === 'fire') { fx.burst(b.pos, 16, { color: 0xff8a3a, size: 0.6, life: 0.4, spread: 4 }); kill(m); }
  else if (m.kind === 'bolt') { fx.burst(b.pos, 12, { color: 0xff5cf0, size: 0.35, life: 0.35, spread: 4 }); kill(m); }
});
world.onContact((a, b) => {
  const ma = a.userData.m, mb = b.userData.m;
  const enemy = ma && ma.owner === 'enemy' ? ma : mb && mb.owner === 'enemy' ? mb : null;
  if (!enemy) return;
  const other = enemy === ma ? b : a;
  if (other.group !== 1) return;
  fx.burst(enemy.body.pos, 16, { color: 0xff5cf0, size: 0.35, life: 0.35, spread: 4 });
  sfx.play('hit', { vol: 0.5, pitch: 1.2 });
  const om = other.userData.m;
  if (om && om.state === 'held') gateToast('block', 'BLOCKED', '#cfd8ff', 0.6);
  kill(enemy);
});

function onDummyHit(d, b, dmg) {
  if (dmg > 25) { G.hitStop = Math.max(G.hitStop, 0.05); cam.shake(0.15); }
  sfx.play('hit', { vol: Math.min(1, 0.3 + dmg / 50), pitch: 0.9 });
  I.rumble(0.2 + dmg / 100, 0.3, 70);
  const m = b.userData.m;
  if (m && m.wasEnemy) floatText(_v1.copy(d.pos).setY(d.pos.y + 3), 'RETURN TO SENDER', { color: '#ff9cf5', size: 14 });
}
function onFireHit(d, b, dmg) {
  d.burn = 2.5;
  onDummyHit(d, b, dmg);
  if (b.userData.m && b.userData.m.state === 'fired') { fx.burst(b.pos, 14, { color: 0xff8a3a, size: 0.6, life: 0.4, spread: 4 }); kill(b.userData.m); }
}

function processHits(dt) {
  arrHeavy.length = 0; arrFire.length = 0;
  for (const m of matter) {
    if (m.dead || m.owner !== 'player' || m.kind === 'air') continue;
    (m.kind === 'fire' ? arrFire : arrHeavy).push(m.body);
  }
  for (const f of frags) if (f.alive) (f.userData.frag === 'fire' ? arrFire : arrHeavy).push(f);
  dummies.processBodies(arrHeavy, { minSpeed: 6, damageScale: 0.5, onHit: onDummyHit });
  dummies.processBodies(arrFire, { minSpeed: 4, damageScale: 1.6, onHit: onFireHit });
  // burning dummies
  for (const d of dummies.list) {
    if (!d.burn || d.burn <= 0) continue;
    if (d.dead > 0) { d.burn = 0; continue; }
    d.burn -= dt;
    dummies.push(dummies.center(d, _v1), 0.01, ZERO, 16, dt);
    if (Math.random() < dt * 30) fx.emit({ pos: _v2.set(d.pos.x + (Math.random() - .5) * 0.8, d.pos.y + 0.5 + Math.random() * 1.6, d.pos.z + (Math.random() - .5) * 0.8), vel: _v3.set(0, 2.5, 0), color: 0xff7a2a, size: 0.7, life: 0.45, grow: 0.3, drag: 1 });
  }
  // fired matter vs turrets
  for (const m of matter) {
    if (m.dead || m.owner !== 'player' || (m.state !== 'fired' && m.state !== 'volley')) continue;
    const tu = turrets.hitTest(m.body.pos, m.body.radius);
    if (tu) {
      tu.down = 6; S.turretKills++;
      hud.toast(m.wasEnemy ? 'RETURN TO SENDER!' : 'TURRET DOWN', m.wasEnemy ? '#ff9cf5' : '#ffd36a');
      fx.burst(tu.pos, 40, { color: 0xffaa44, size: 0.6, life: 0.6, spread: 8 });
      rings.spawn(tu.pos, { color: 0xffaa44, maxRadius: 3, life: 0.4, normal: _v1.subVectors(G.camera.position, tu.pos).normalize() });
      sfx.play('crack', { vol: 0.9, pitch: 0.5 }); sfx.play('zap', { vol: 0.5, pitch: 0.6 });
      G.hitStop = 0.07; juice(0.2, 0, 0.6, 0.6, 150);
      kill(m);
    }
  }
  // enemy bolts vs player
  const feet = player.feet;
  for (const m of matter) {
    if (m.dead || m.owner !== 'enemy') continue;
    const p = m.body.pos;
    const cy = Math.max(feet.y + 0.4, Math.min(p.y, feet.y + 1.6));
    const dx = p.x - feet.x, dy = p.y - cy, dz = p.z - feet.z;
    if (dx * dx + dy * dy + dz * dz < 0.75 * 0.75) {
      _v1.copy(m.body.vel).normalize();
      player.knock(_v2.copy(_v1).multiplyScalar(6).setY(3));
      S.hitsTaken++;
      fx.burst(p, 20, { color: 0xff5cf0, size: 0.45, life: 0.4, spread: 5 });
      sfx.play('hit', { vol: 0.9, pitch: 0.6 });
      juice(0.35, -0.03, 0.8, 0.8, 180);
      gateToast('ouch', 'HIT — try REDIRECT (Shift / B)', '#ff8aa8', 2);
      kill(m);
    }
  }
}

/* ============================== movement ============================== */
function updateMovement(dt, mv, flow) {
  const b = player.body;
  const grounded = b.grounded;
  if (grounded) { S.coyote = 0.12; S.airSources = AIR_SOURCE_BUDGET; } else S.coyote -= dt;
  cam.moveDir(mv, _wish);
  const wl = Math.hypot(_wish.x, _wish.z);
  const feet = player.feet;
  const hAbove = feet.y - surfaceBelow(feet);
  // ground-surf: CHANNEL at the ground in front of you while moving forward (earth)
  const wantSurf = S.channeling && S.element === 'earth' && mv.y > 0.3 && (_aim.y < -0.15 || FORMS[S.form] === 'WAVE') && hAbove < 0.7 && b.vel.y < 3;
  if (wantSurf && !S.surfing) { sfx.play('crack', { vol: 0.5, pitch: 0.7 }); juice(0.08, 0, 0.3, 0.3, 80); }
  S.surfing = wantSurf;
  if (S.slideCd > 0) S.slideCd -= dt;
  if (S.slideT > 0) S.slideT -= dt;
  if (S.surfing) {
    S.surfT += dt;
    cam.flatForward(_fwd); cam.flatRight(_right);
    _v1.copy(_fwd).multiplyScalar(Math.max(0.3, mv.y)).addScaledVector(_right, mv.x * 0.7).normalize();
    const sp = SURF * (0.6 + 0.4 * flow);
    moveToward(b.vel, _v1.x * sp, _v1.z * sp, 40 * dt);
    if (b.vel.y < 0 && hAbove < 0.25) b.vel.y = 0;
    // crest visuals
    if (S.surfT % 0.045 < dt) {
      const side = ((S.surfT / 0.045) | 0) % 2 ? 1 : -1;
      const sy = surfaceBelow(feet);
      surfRocks.spawn(feet.x + _v1.x * 0.9 + _right.x * side * 0.45, sy, feet.z + _v1.z * 0.9 + _right.z * side * 0.45, 0.8 + (S.surfT * 7 % 1) * 0.4);
      dust.emit({ pos: _v2.set(feet.x - _v1.x * 0.8, sy + 0.2, feet.z - _v1.z * 0.8), vel: _v3.set(-_v1.x * 3 + side * _right.x * 3, 2, -_v1.z * 3 + side * _right.z * 3), color: 0x9c8466, size: 1.0, life: 0.7, drag: 2, grow: 1.8, alpha: 0.7 });
    }
    // bowl dummies over
    for (const d of dummies.list) {
      if (d.dead > 0 || (d.cooldowns.get('surf') || 0) > 0) continue;
      _v2.subVectors(d.pos, feet); _v2.y = 0;
      if (_v2.lengthSq() < 1.6 * 1.6) {
        d.cooldowns.set('surf', 0.8);
        dummies.hit(d, _v3.copy(_v1).multiplyScalar(8).setY(10).multiplyScalar(60), 12);
        d.vel.y = Math.max(d.vel.y, 9);
        juice(0.15, 0, 0.5, 0.4, 100); sfx.play('crack', { vol: 0.7, pitch: 0.7 });
      }
    }
    I.rumble(0.15, 0.1, 40);
    player.setArmTarget('R', _v2.copy(feet).addScaledVector(_v1, 2)); player.setArmTarget('L', _v2); S.armT = 0.15;
  } else {
    S.surfT = 0;
    const hv = Math.hypot(b.vel.x, b.vel.z);
    if (grounded) {
      if (S.slideT > 0) moveToward(b.vel, 0, 0, 3 * dt);
      else {
        const accel = hv > RUN + 0.5 ? 18 : 70;   // overspeed: skid (keeps landing momentum briefly)
        moveToward(b.vel, _wish.x * RUN, _wish.z * RUN, accel * dt);
      }
    } else if (wl > 0.01) {
      // air strafe: can add speed along wish up to RUN, never brakes existing momentum
      const wx = _wish.x / wl, wz = _wish.z / wl;
      const vp = b.vel.x * wx + b.vel.z * wz;
      const add = Math.max(0, Math.min(RUN * wl - vp, AIR_ACC * (S.hovering ? 1.6 : 1) * dt));
      b.vel.x += wx * add; b.vel.z += wz * add;
    }
  }
  // jump
  if ((I.keyPressed('Space') || I.btnPressed(PAD.A)) && S.coyote > 0) {
    b.vel.y = Math.max(b.vel.y, JUMP); b.grounded = false; S.coyote = 0;
    sfx.play('pop', { vol: 0.3, pitch: 0.7 });
    if (S.surfing) dust.burst(feet, 12, { color: 0x9c8466, size: 0.8, life: 0.6, spread: 4, upBias: 1 });
  }
  // slide
  if ((I.keyPressed('KeyC') || I.btnPressed(PAD.X)) && grounded && S.slideCd <= 0) {
    if (wl > 0.1) { _v1.set(_wish.x / wl, 0, _wish.z / wl); } else cam.flatForward(_v1);
    const hv = Math.hypot(b.vel.x, b.vel.z);
    const boost = Math.max(0, Math.min(5, 13 - hv));
    b.vel.x += _v1.x * boost; b.vel.z += _v1.z * boost;
    S.slideT = 0.7; S.slideCd = 1.0;
    dust.burst(feet, 14, { color: 0x9c8466, size: 0.7, life: 0.5, spread: 3, upBias: 0.5 });
    sfx.play('whoosh', { vol: 0.4, pitch: 0.6 });
  }
  if (S.slideT > 0 && grounded && S.time % 0.05 < dt) dust.emit({ pos: feet, vel: _v2.set(0, 1, 0), color: 0x9c8466, size: 0.8, life: 0.5, drag: 2 });
}

/* ============================== input helpers ============================== */
function setForm(i) {
  i = ((i % 4) + 4) % 4;
  if (i === S.form) return;
  S.form = i;
  sfx.play('pop', { vol: 0.3, pitch: 1 + i * 0.15 });
  I.rumble(0.05, 0.15, 30);
  // snap a burst on each held piece to show the reshape
  for (const m of held) (m.kind === 'earth' ? dust : fx).burst(m.body.pos, 3, { color: m.kind === 'earth' ? 0x9c8466 : 0xffffff, size: 0.3, life: 0.25, spread: 2 });
}
function setElement(e) {
  if (S.element === e) return;
  S.element = e;
  sfx.play('pop', { vol: 0.35, pitch: e === 'earth' ? 0.6 : e === 'air' ? 1.4 : 1.0 });
  gateToast('el', `SOURCE: ${MAT[e].name}`, MAT[e].color, 0.1);
}
function handleModeInput(dt) {
  if (I.keyPressed('Digit1') || I.btnPressed(PAD.UP)) setElement('earth');
  if (I.keyPressed('Digit2') || I.btnPressed(PAD.LEFT)) setElement('air');
  if (I.keyPressed('Digit3') || I.btnPressed(PAD.RIGHT)) setElement('fire');
  if (I.keyPressed('Digit4')) gateToast('water', 'Water not in this build', '#9fc8ff');
  if (I.keyPressed('KeyF')) setForm(S.form + 1);
  if (I.mouse.wheel) { S.lastWheel += I.mouse.wheel; while (S.lastWheel >= 0.9) { setForm(S.form + 1); S.lastWheel -= 1; } while (S.lastWheel <= -0.9) { setForm(S.form - 1); S.lastWheel += 1; } }
  else S.lastWheel *= 0.9;
  // pad: LB + RS flick chooses, LB tap cycles
  if (I.btnPressed(PAD.LB)) { S.lbT = 0; S.lbFlicked = false; }
  if (I.btn(PAD.LB) && S.lbT >= 0) {
    S.lbT += dt;
    if (!S.lbFlicked && I.pad.rmag > 0.65) {
      const ax = I.pad.rx, ay = I.pad.ry;
      const f = Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? 2 : 0) : (ay < 0 ? 1 : 3);
      setForm(f); S.lbFlicked = true;
    }
    if (I.pad.rmag < 0.3) S.lbFlicked = false;
  }
  if (I.btnReleased(PAD.LB)) { if (!S.lbFlicked && S.lbT >= 0 && S.lbT < 0.3) setForm(S.form + 1); S.lbT = -1; }
  if (I.keyPressed('KeyT') || I.btnPressed(PAD.DOWN)) {
    turrets.enabled = !turrets.enabled;
    hud.toast(turrets.enabled ? 'TURRETS ON' : 'TURRETS OFF', '#ff9cf5');
    if (!turrets.enabled) for (const m of matter) if (m.owner === 'enemy') kill(m);
  }
  if (I.keyPressed('KeyR') || I.btnPressed(PAD.Y)) { course.reset(); hud.toast('RING COURSE RESET', '#ffd23a'); }
  if (I.btnPressed(PAD.RS) && !I.btn(PAD.LB)) cam.pitch = -0.15;
}

/* ============================== main update ============================== */
G.update = (dt, t) => {
  S.time += dt;
  engine.timeScale = performance.now() < S.slowmoUntil ? 0.3 : 1;
  // compact lists
  for (let i = matter.length - 1; i >= 0; i--) if (matter[i].dead) matter.splice(i, 1);
  for (let i = frags.length - 1; i >= 0; i--) if (!frags[i].alive) frags.splice(i, 1);

  // look
  const lbHeld = I.btn(PAD.LB);
  const sens = 0.0024;
  cam.look(I.mouse.dx * sens + (lbHeld ? 0 : I.pad.rx * 3.2 * dt), I.mouse.dy * sens + (lbHeld ? 0 : I.pad.ry * 2.4 * dt));
  computeAim();
  handleModeInput(dt);

  held.length = 0;
  for (const m of matter) if (!m.dead && m.state === 'held' && m.owner === 'player') held.push(m);

  const mvRaw = I.moveVector();
  const mv = { x: mvRaw.x, y: mvRaw.y };
  const padFlow = I.pad.lt;
  S.channeling = I.mouse.buttons[2] || padFlow > 0.08;
  const flow = I.mouse.buttons[2] ? 1 : Math.min(1, padFlow * 1.1);

  updateMovement(dt, mv, flow);
  const grounded = player.grounded;
  updateSource(dt, grounded);
  updateRedirect(dt);

  if (S.impulseCd > 0) S.impulseCd -= dt;
  if ((I.mouse.pressed[0] || I.btnPressed(PAD.RT)) && S.impulseCd <= 0) {
    held.length = 0;
    for (const m of matter) if (!m.dead && m.state === 'held' && m.owner === 'player') held.push(m);
    doImpulse(mv);
    S.impulseCd = 0.12;
  }
  held.length = 0;
  for (const m of matter) if (!m.dead && m.state === 'held' && m.owner === 'player') held.push(m);
  updateChannel(dt, flow, mv);
  updateHeld(dt);
  updateVolleys(dt);
  updateGusts(dt);

  // fired matter: curve + trails + fire lifetime
  for (const m of matter) {
    if (m.dead || m.state !== 'fired') continue;
    const b = m.body;
    if (m.curveT > 0) { m.curveT -= dt; b.vel.addScaledVector(m.curve, dt); }
    if (m.kind === 'fire') fx.emit({ pos: b.pos, vel: _v1.copy(b.vel).multiplyScalar(0.1), color: 0xff7a2a, size: 0.8, life: 0.22, grow: 0.3 });
    else if (m.kind === 'bolt') fx.emit({ pos: b.pos, vel: ZERO, color: 0xff5cf0, size: 0.55, life: 0.2 });
    else if (m.kind === 'earth' && b.speed > 15) dust.emit({ pos: b.pos, vel: ZERO, color: 0xb09878, size: 0.35, life: 0.25, alpha: 0.5 });
    if (m.mesh) { m.mesh.rotation.x += dt * 8; m.mesh.rotation.z += dt * 5; }
  }
  for (const m of matter) if (!m.dead && m.owner === 'enemy') fx.emit({ pos: m.body.pos, vel: ZERO, color: 0xff5cf0, size: 0.6, life: 0.25 });
  for (const f of frags) if (f.alive && f.userData.frag === 'fire') fx.emit({ pos: f.pos, vel: _v1.copy(f.vel).multiplyScalar(0.2), color: S.time % 0.1 < 0.05 ? 0xff9a3a : 0xffd070, size: 0.9, life: 0.18, grow: 1.6 });

  // stamina
  if (S.staminaDelay > 0) S.staminaDelay -= dt; else S.stamina = Math.min(100, S.stamina + 22 * dt);

  turrets.update(dt, _v1.copy(player.feet).setY(player.feet.y + 1.2), spawnBolt);
  processHits(dt);
};

/* ============================== late update: camera, HUD ============================== */
const meterMatter = hud.meter('Matter 0/8', '#d2a46a');
const meterStam = hud.meter('Stamina (fire)', '#ff8a3a');
const meterRedir = hud.meter('Redirect', '#7fe8ff');
const elEl = document.querySelector('#p3 .elems');
const formEl = document.querySelector('#p3 .forms');
const pipsEl = document.querySelector('#p3 .pips');
const hintEl = document.querySelector('#p3 .aimhint');
const wheelEl = document.querySelector('#p3 .wheel');
const speedEl = document.querySelector('#p3 .speedo');
const crossEl = document.querySelector('.crosshair');
elEl.innerHTML = ELEMENTS.map((e, i) => `<span class="chip" style="color:${MAT[e].color}"><small>${i + 1}</small>${MAT[e].name}</span>`).join('');
formEl.innerHTML = FORMS.map(f => `<span class="chip" style="color:#ffe2a8">${{ SPHERE: '◎', WALL: '▮', BLADE: '—', WAVE: '∿' }[f]} ${f}</span>`).join('');
const elChips = [...elEl.children], formChips = [...formEl.children], wheelChips = [...wheelEl.children];
const WHEEL_IDX = [3, 0, 1, 2];
let hudKey = '';

G.lateUpdate = (dt) => {
  player.update(dt, ZERO, { faceMove: false });
  // face the aim (TPS-style), lean while surfing
  player.faceDir(cam.flatForward(_v1));
  player.group.scale.y = S.slideT > 0 && player.grounded ? 0.72 : 1;
  if (S.armT > 0) { S.armT -= dt; if (S.armT <= 0) { player.setArmTarget('R', null); if (!S.srcAct) player.setArmTarget('L', null); } }
  cam.distance = 6 + Math.min(3, Math.max(0, player.feet.y - 3) * 0.12);
  cam.update(dt, player.feet);
  S.kick *= Math.exp(-dt * 14);
  G.camera.rotateX(S.kick);
  const sp = player.vel.length();
  S.fovPunch *= Math.exp(-dt * 5);
  const fov = 65 + Math.min(14, Math.max(0, sp - 9) * 0.7) + S.fovPunch;
  if (Math.abs(G.camera.fov - fov) > 0.05) { G.camera.fov += (fov - G.camera.fov) * Math.min(1, dt * 8); G.camera.updateProjectionMatrix(); }
  engine.followShadow(player.feet);
  pillars.update(dt); craters.update(dt); surfRocks.update(dt);

  // control sphere indicator
  player.chest(_chest);
  ctrlRing.position.copy(_chest); ctrlRing2.position.copy(_chest);
  ctrlRing2.rotation.set(Math.PI / 2 + 0.5, S.time * 0.8, 0);
  ctrlRing.material.color.set(MAT[S.element].color);
  ctrlRing.material.opacity = 0.08 + held.length * 0.035 + (S.srcAct ? 0.2 : 0);
  ctrlRing2.visible = held.length > 0;
  const rk = S.redirT > 0 ? S.redirT / REDIR_WINDOW : 0;
  redirBubble.position.copy(_chest); redirBubble.material.opacity = rk * 0.35; redirBubble.visible = rk > 0;
  redirBubble.rotation.y += dt * 3; redirBubble.scale.setScalar(0.85 + 0.15 * rk);

  // rings course
  const ev = course.update(dt, _prevChest, _chest, S.time);
  if (ev === 'ring') {
    hud.toast(`RING ${course.count}/${course.rings.length}`, '#ffd23a'); sfx.play('pop', { vol: 0.6, pitch: 1.5 + course.count * 0.1 }); I.rumble(0.3, 0.5, 100);
    fx.burst(_chest, 30, { color: 0xffd23a, size: 0.5, life: 0.6, spread: 6 });
  } else if (ev === 'done') {
    hud.toast(`COURSE ${fmtTime(course.elapsed())}${course.best === course.elapsed() ? ' — BEST' : ''}`, '#66ff99');
    sfx.play('ice', { vol: 0.8, pitch: 0.6 }); I.rumble(0.8, 0.8, 300);
  }
  _prevChest.copy(_chest);
  S.maxHeight = Math.max(S.maxHeight, player.feet.y);

  // aim hint / crosshair state
  let flag = '';
  if (S.surfing) flag = 'surf';
  else if (held.length && -_aim.y > 0.55) flag = 'launch';
  else if (S.redirT > 0) flag = 'redir';
  if (flag !== S.aimFlags) {
    S.aimFlags = flag;
    if (crossEl) { crossEl.classList.toggle('launch', flag === 'launch'); crossEl.classList.toggle('redir', flag === 'redir'); }
    hintEl.textContent = flag === 'launch' ? (FORMS[S.form] === 'WALL' && held.length > 1 ? `▲ MEGA LAUNCH ×${held.length}` : '▲ LAUNCH') : flag === 'surf' ? '≋ SURFING' : flag === 'redir' ? '◌ REDIRECT' : '';
    hintEl.style.color = flag === 'launch' ? '#ffb347' : flag === 'surf' ? '#d2a46a' : '#7fe8ff';
  }

  // meters
  meterMatter.set(held.length / CAP);
  meterMatter.label(`Matter ${held.length}/${CAP}` + (held.some(m => m.stored > 0) ? ' · stored ⚡' : ''));
  meterStam.set(S.stamina / 100);
  meterRedir.set(S.redirT > 0 ? 1 : 1 - Math.max(0, S.redirCd) / (REDIR_WINDOW + REDIR_CD));
  meterRedir.color(S.redirT > 0 ? '#ffffff' : S.redirCd <= 0 ? '#7fe8ff' : '#3b6f80');

  const key = `${S.element}|${S.form}|${S.airSources}|${player.grounded}|${I.btn(PAD.LB)}`;
  if (key !== hudKey) {
    hudKey = key;
    elChips.forEach((c, i) => c.classList.toggle('on', ELEMENTS[i] === S.element));
    formChips.forEach((c, i) => c.classList.toggle('on', i === S.form));
    wheelChips.forEach((c, i) => c.classList.toggle('on', i === WHEEL_IDX[S.form]));
    wheelEl.classList.toggle('show', I.btn(PAD.LB));
    let p = 'AIR-SOURCE';
    for (let i = 0; i < AIR_SOURCE_BUDGET; i++) p += `<span class="pip ${i < S.airSources ? 'full' : ''}"></span>`;
    pipsEl.innerHTML = p;
  }
  const hs = Math.hypot(player.vel.x, player.vel.z);
  speedEl.textContent = `${hs.toFixed(1)} m/s  ·  ${Math.max(0, player.feet.y).toFixed(1)} m`;
  const el = course.elapsed();
  hud.setStatus(
    `<b>Rings</b> ${course.count}/${course.rings.length} · ${fmtTime(el)}${course.best !== null ? ` · best ${fmtTime(course.best)}` : ''}<br>` +
    `Launches ${S.launches} (air ${S.airLaunches}) · max height ${S.maxHeight.toFixed(1)} m<br>` +
    `Redirects ${S.redirects} · <span style="color:#ffd36a">perfect ${S.perfects}</span> · turrets ${turrets.enabled ? 'ON' : 'OFF'} (downed ${S.turretKills}) · hits taken ${S.hitsTaken}<br>` +
    `<span style="opacity:.7">dmg dealt ${Math.round(dummies.totalDamage)} · bodies ${world.bodies.length}</span>`);
};

// ambient loops
let loops = null;
hud.onStart(() => {
  if (loops) return;
  loops = { rumble: sfx.loop('rumble'), wind: sfx.loop('wind'), fire: sfx.loop('fire') };
  engine.onFrame(() => {
    if (hud.paused) { loops.rumble.set(0); loops.wind.set(0); loops.fire.set(0); return; }
    const sp = player.vel.length();
    loops.rumble.set(S.surfing ? 0.7 : (S.channeling && FORMS[S.form] !== 'SPHERE' && held.length ? 0.3 : 0), S.surfing ? 1.4 : 1);
    loops.wind.set(Math.min(0.6, Math.max(0, sp - 10) * 0.03) + (S.hovering ? 0.5 : 0), 1 + sp * 0.02);
    loops.fire.set(S.channeling && !S.surfing && held.length === 0 && S.element === 'fire' ? 0.6 : 0, 1.2);
  });
});

G.p3.fn = { setForm, setElement, spawnBolt, makeMatter };
G.start();
