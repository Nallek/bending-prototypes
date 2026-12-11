// Prototype 2 — "Full 3D Spatial Control": one 3D bending focus + Push / Pull / Condense / Disperse + stance.
// No movesets: every technique (shield, whip, wave, ice wall, ice spikes, mist screen, spout) emerges from the verbs.
import * as THREE from 'three';
import { bootstrap } from '../core/game.js';
import { Player, floatText } from '../core/actors.js';
import { IsoCam } from '../core/cameras.js';
import { Body } from '../core/physics.js';
import { PAD } from '../core/input.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const MIST = 0, LIQUID = 1, ICE = 2;
const STATE_NAMES = ['MIST', 'LIQUID', 'ICE'];
const STATE_CSS = ['#eef4ff', '#3aa8ff', '#a8e6ff'];
const STATE_HEX = [0xeef4ff, 0x3aa8ff, 0xa8e6ff];
const MAX_WATER = 250, REACH = 16, H_MIN = 0.25, H_MAX = 8, WR = 0.26;

const CONCEPT = `
<ul>
  <li><b>No moveset.</b> You control one 3D <b>bending focus</b>: the mouse picks X/Y on the ground, the <b>scroll wheel sets its height</b> (watch the stem + shadow ring). The cursor is always free.</li>
  <li><b>RMB = PULL</b> water inside the influence ring toward the focus (pools, barrels &amp; puddles pour out new water). <b>LMB = PUSH</b> it away along player→focus, plus your footwork and how fast you sweep the focus. Both ramp up while held — tap for a little, hold for a lot.</li>
  <li><b>Q / E</b> condense / disperse whatever is under your influence: <b>Mist ↔ Liquid ↔ Ice</b>. Ice you aren't holding freezes in place. Water is conserved: drop it and it puddles — pull it back.</li>
  <li><b>Ctrl</b> (or C) roots you: no walking, ×2 force, no knockback. <b>Space</b> jumps — standing on water it becomes a spout.</li>
</ul>
<div class="techs">
  <div class="techs-title">Techniques — none are buttons, all are verbs</div>
  <div class="tn">Shield</div><div class="th">put the focus on your own chest and pull — the water orbits you and eats fireballs</div>
  <div class="tn">Whip</div><div class="th">hold pull and sweep the mouse fast — the mass trails and lashes through targets</div>
  <div class="tn">Wave</div><div class="th">scroll the focus low, gather water, step in (W) and push</div>
  <div class="tn">Ice wall</div><div class="th">pull water low, let go, press Q — it freezes where it lies (pull more on top, Q again). Or freeze a wave mid-flight.</div>
  <div class="tn">Ice spikes</div><div class="th">hold pull, Q twice to ice, then push — heavy shards that stick where they land</div>
  <div class="tn">Mist screen</div><div class="th">E to mist, push gently — the fire spirit can't aim through it; mist rains back down later</div>
  <div class="tn">Water cannon</div><div class="th">hold pull AND push at a pool — it feeds a continuous jet</div>
  <div class="tn">Spout</div><div class="th">pull water under your own feet, then hold Space to ride it up</div>
</div>`;

const G = bootstrap({
  title: 'P2 · Spatial Water',
  tagline: 'Push · Pull · Depth · Phase — every technique emerges from a free 3D focus point',
  concept: CONCEPT,
  pointerLock: false, crosshair: false, arenaRadius: 40,
  dummies: {
    hp: 150,
    positions: [V(0, 0, -10), V(-8, 0, -15), V(8, 0, -20), V(-18, 0, 0), V(18, 0, -4)],
  },
  kbm: [
    ['Mouse', 'aim the bending focus'],
    ['Wheel', 'focus height (0 – 8 m)'],
    ['RMB', 'PULL — gather / carry / draw from sources'],
    ['LMB', 'PUSH — tap = small, hold = stream'],
    ['Q', 'CONDENSE  mist → liquid → ice'],
    ['E', 'DISPERSE  ice → liquid → mist'],
    ['WASD', 'footwork (adds to push)'],
    ['Space', 'jump / ride a water spout'],
    ['Ctrl / C', 'hold ROOT: ×2 force, no knockback'],
  ],
  pad: [
    ['LS', 'move (adds to push)'],
    ['RS', 'fly the focus · R3 = snap in front'],
    ['RB / LB', 'raise / lower focus (or D-pad ↑↓)'],
    ['LT', 'PULL — analog pressure'],
    ['RT', 'PUSH — analog pressure'],
    ['X', 'CONDENSE  mist → liquid → ice'],
    ['Y', 'DISPERSE  ice → liquid → mist'],
    ['A', 'jump / ride a water spout'],
    ['B', 'hold ROOT: ×2 force, no knockback'],
  ],
});
window.__G = G;
const { scene, world, input: I, fx, dust, rings, sfx, hud, dummies, engine } = G;

/* ------------------------------------------------------------------ actors */
const player = new Player(engine, world, { color: 0x2f6fb5, pos: V(0, 0.45, 8) });
const cam = new IsoCam(G.camera, { angle: 0.93, distance: 27, fov: 45 });
cam.focus.copy(player.feet);
const legs = player.group.children[1];

dummies.list[2].mover = { origin: V(8, 0, -20), axis: V(1, 0, 0), amp: 6, speed: 0.9 };
dummies.list[4].mover = { origin: V(18, 0, -4), axis: V(0, 0, 1), amp: 6, speed: 0.7 };
for (const d of dummies.list) { d._dmg = 0; d._imp = V(); d._t = 0; }

/* ------------------------------------------------------------------ temps */
const _a = V(), _b = V(), _c = V(), _chest = V(), _D = V(), _pv = V(), _perp = V(), _wish = V(), _ev = V(), _ep = V();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V(), _col = new THREE.Color();
const UP = V(0, 1, 0);
const COL_DEEP = new THREE.Color(0x1d6fc0), COL_FOAM = new THREE.Color(0xe4f6ff), COL_HELD = new THREE.Color(0x3fc2ff);
const COL_ICE = new THREE.Color(0xd8f6ff), COL_ICE_FLY = new THREE.Color(0xf4fdff), COL_ICE_MELT = new THREE.Color(0x8fd0f0);

/* ------------------------------------------------------------------ water bodies */
const SP = [
  { mass: 0.3, drag: 2.2, rest: 0.1, fric: 0.05, g: 0.03, coll: false }, // mist
  { mass: 1.0, drag: 0.35, rest: 0.05, fric: 0.04, g: 1, coll: true },   // liquid
  { mass: 3.0, drag: 0.05, rest: 0.2, fric: 0.3, g: 1, coll: true },     // ice
];
const waters = [];
function setState(b, st) {
  const ud = b.userData, p = SP[st];
  ud.st = st; b.mass = p.mass; b.drag = p.drag; b.restitution = p.rest; b.friction = p.fric;
  b.gravityScale = p.g; b.collideBodies = p.coll; ud.idle = 0; ud.rest = 0; ud.stick = false;
}
function freeze(b) {
  const ud = b.userData;
  ud.frozen = true; ud.frozenT = 0; ud.ctrl = 0; ud.held = false; b.kinematic = true; b.vel.set(0, 0, 0);
}
function unfreeze(b) { b.userData.frozen = false; b.kinematic = false; }
function spawnWater(pos, vel, st = LIQUID) {
  if (waters.length >= MAX_WATER) return null;
  // random point in unit ball for blob offset
  let ox, oy, oz;
  do { ox = Math.random() * 2 - 1; oy = Math.random() * 2 - 1; oz = Math.random() * 2 - 1; } while (ox * ox + oy * oy + oz * oz > 1);
  const b = new Body({
    pos, vel, radius: WR, mass: 1,
    userData: {
      water: true, st, frozen: false, ctrl: 0, held: false, thrown: 0, idle: 0, frozenT: 0, rest: 0, stick: false,
      seed: Math.random(), ox, oy, oz, hitCd: 0, spout: false,
      rq: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)),
    },
  });
  setState(b, st);
  world.add(b); waters.push(b);
  return b;
}

/* ------------------------------------------------------------------ sources */
const sources = [];
const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8b8274, roughness: 0.9 });
const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.85 });
const bandMat = new THREE.MeshStandardMaterial({ color: 0x3a3836, roughness: 0.45, metalness: 0.6 });
const srcWaterMat = () => new THREE.MeshStandardMaterial({ color: 0x2c86cf, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.88, emissive: 0x0a2c48 });
function addPool(x, z, r) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.24, 8, 48), stoneMat);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.08; rim.castShadow = true; rim.receiveShadow = true;
  const bed = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshStandardMaterial({ color: 0x34444c, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
  bed.rotation.x = -Math.PI / 2; bed.position.y = 0.012; bed.receiveShadow = true;
  const water = new THREE.Mesh(new THREE.CircleGeometry(r - 0.06, 48), srcWaterMat());
  water.rotation.x = -Math.PI / 2; water.position.y = 0.1; water.receiveShadow = true;
  g.add(rim, bed, water); scene.add(g);
  sources.push({ kind: 'pool', pos: V(x, 0, z), r, top: 0.1, cap: 220, amount: 220, regen: 4, acc: 0, water, lo: 0.025, hi: 0.11 });
}
function addBarrel(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.46, 1.1, 18, 1, true), woodMat);
  body.position.y = 0.55; body.castShadow = true; body.receiveShadow = true;
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.44, 1.08, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x3a2614, side: THREE.BackSide }));
  inner.position.y = 0.55;
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.45, 18), woodMat); bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.05;
  const b1 = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 6, 24), bandMat); b1.rotation.x = Math.PI / 2; b1.position.y = 0.25;
  const b2 = b1.clone(); b2.position.y = 0.88;
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.45, 18), srcWaterMat()); water.rotation.x = -Math.PI / 2; water.position.y = 1.0;
  g.add(body, inner, bottom, b1, b2, water); scene.add(g);
  engine.boxes.push({ min: V(x - 0.47, 0, z - 0.47), max: V(x + 0.47, 1.1, z + 0.47) });
  sources.push({ kind: 'barrel', pos: V(x, 0, z), r: 0.45, top: 1.15, cap: 30, amount: 30, regen: 0.6, acc: 0, water, lo: 0.2, hi: 1.0 });
}
function addPuddle(x, z, r) {
  const water = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshStandardMaterial({ color: 0x2f6f9c, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
  water.rotation.x = -Math.PI / 2; water.position.set(x, 0.02, z); water.receiveShadow = true; scene.add(water);
  sources.push({ kind: 'puddle', pos: V(x, 0, z), r, top: 0.05, cap: 14, amount: 14, regen: 0.25, acc: 0, water });
}
addPool(-6, 3.5, 2.4);
addPool(9, 12, 2.7);
addPool(-14, -12, 2.8);
addBarrel(5, 3.5);
addBarrel(-11, 7);
addBarrel(-3, -19);
addPuddle(3.5, -4.5, 1.2);
addPuddle(-8.5, -2, 1.0);
addPuddle(13, -15, 1.1);

// some spilled water to start with, right in front of the player
for (let i = 0; i < 22; i++) spawnWater(V(2.6 + (Math.random() - 0.5) * 1.6, 0.3 + Math.random() * 0.6, 4.6 + (Math.random() - 0.5) * 1.6), V());

/* ------------------------------------------------------------------ water rendering */
const liqMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x05213a, transparent: true, opacity: 0.9 });
const liqMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), liqMat, MAX_WATER + 4);
const iceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.08, flatShading: true, emissive: 0x2a7090, emissiveIntensity: 0.35, transparent: true, opacity: 0.93 });
const iceMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), iceMat, MAX_WATER + 4);
const mistMat = new THREE.MeshBasicMaterial({ color: 0xf2f7ff, transparent: true, opacity: 0.12, depthWrite: false });
const mistMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), mistMat, MAX_WATER + 4);
for (const im of [liqMesh, iceMesh, mistMesh]) {
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.frustumCulled = false; im.count = 0;
  scene.add(im);
}
for (let i = 0; i < MAX_WATER + 4; i++) { liqMesh.setColorAt(i, COL_DEEP); iceMesh.setColorAt(i, COL_ICE); }
liqMesh.castShadow = true; iceMesh.castShadow = true; iceMesh.receiveShadow = true;
mistMesh.renderOrder = 8;

/* ------------------------------------------------------------------ focus visuals */
const addMat = (color, opacity = 1, depthTest = true) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest, blending: THREE.AdditiveBlending });
const reticle = new THREE.Group(); scene.add(reticle);
const retCoreMat = addMat(0x9fe6ff, 1, false);
const retCore = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), retCoreMat); retCore.renderOrder = 30;
const retGlow = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), addMat(0x4fc8ff, 0.25, false)); retGlow.renderOrder = 29;
const retPivot = new THREE.Group();
const retRingMat = addMat(0x9fe6ff, 0.9, false);
const retRing = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 40, 1, 0, Math.PI * 1.6), retRingMat); retRing.renderOrder = 30;
const retRing2 = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.54, 40, 1, 0, Math.PI * 0.6), retRingMat); retRing2.renderOrder = 30;
retPivot.add(retRing, retRing2);
reticle.add(retCore, retGlow, retPivot);
// stem down to the ground + shadow ring (height cue)
const stemGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 6); stemGeo.translate(0, 0.5, 0);
const stemMat = new THREE.MeshBasicMaterial({ color: 0xcff2ff, transparent: true, opacity: 0.55, depthWrite: false });
const stem = new THREE.Mesh(stemGeo, stemMat); scene.add(stem);
const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false }));
shadowDisc.rotation.x = -Math.PI / 2; scene.add(shadowDisc);
const shadowRingMat = new THREE.MeshBasicMaterial({ color: 0xbfeeff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
const shadowRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 32), shadowRingMat); shadowRing.rotation.x = -Math.PI / 2; scene.add(shadowRing);
// influence rings: one at focus height, one footprint on the ground
const infRingMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
const infRing = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 72), infRingMat); infRing.rotation.x = -Math.PI / 2; infRing.renderOrder = 12; scene.add(infRing);
const infGroundMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
const infGround = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 72), infGroundMat); infGround.rotation.x = -Math.PI / 2; scene.add(infGround);
// tether hands -> focus, and strain line focus -> cursor
const mkLine = (color, opacity) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); l.frustumCulled = false; scene.add(l); return l;
};
const tether = mkLine(0x9fe6ff, 0.35);
const strainLine = mkLine(0xff5a4a, 0.7);
function setLine(l, a, b) { const p = l.geometry.attributes.position.array; p[0] = a.x; p[1] = a.y; p[2] = a.z; p[3] = b.x; p[4] = b.y; p[5] = b.z; l.geometry.attributes.position.needsUpdate = true; }
// root ring
const rootRingMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
const rootRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 40), rootRingMat); rootRing.rotation.x = -Math.PI / 2; scene.add(rootRing);

/* ------------------------------------------------------------------ fire spirit + fireballs */
const spirit = { pos: V(-10, 2.4, -26), vel: V(), hp: 150, maxHp: 150, fireT: 3.5, dead: 0, flash: 0, blind: false, lastSeen: V() };
const spiritG = new THREE.Group(); scene.add(spiritG);
const spCoreMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
const spCore = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), spCoreMat);
const spShell = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 12), addMat(0xff5a1f, 0.35));
const spEyes = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0x401000 }));
spEyes.position.set(0, 0.1, 0.42);
const spLight = new THREE.PointLight(0xff7a2a, 18, 14, 1.4);
spiritG.add(spCore, spShell, spEyes, spLight);
const spBarBg = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.12), new THREE.MeshBasicMaterial({ color: 0x220000, transparent: true, opacity: 0.6, depthTest: false }));
const spBar = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.12), new THREE.MeshBasicMaterial({ color: 0xff7a2a, depthTest: false }));
spBarBg.renderOrder = 20; spBar.renderOrder = 21;
const spBarG = new THREE.Group(); spBarG.add(spBarBg, spBar); spBarG.position.y = 1.35; spiritG.add(spBarG);
const fbGeo = new THREE.SphereGeometry(0.35, 12, 10);
const fbMat = new THREE.MeshBasicMaterial({ color: 0xffa040 });
const fireballs = [];
world.onRemove((b) => { if (b.mesh) scene.remove(b.mesh); });

/* ------------------------------------------------------------------ HUD */
const mWater = hud.meter('Water held', '#3aa8ff');
const mPull = hud.meter('Pull', '#5fd8ff');
const mPush = hud.meter('Push', '#ffb84a');
const mState = hud.meter('State', '#3aa8ff');
const mHp = hud.meter('HP', '#ff6a5a');
const hudRoot = document.getElementById('hud');
const pills = document.createElement('div');
pills.className = 'phase-pills';
pills.innerHTML = '<span class="p-mist">MIST</span><span class="arrow">↔</span><span class="p-liquid">LIQUID</span><span class="arrow">↔</span><span class="p-ice">ICE</span>';
hudRoot.appendChild(pills);
const pillEls = [pills.querySelector('.p-mist'), pills.querySelector('.p-liquid'), pills.querySelector('.p-ice')];
const phaseHint = document.createElement('div'); phaseHint.className = 'phase-hint'; hudRoot.appendChild(phaseHint);
function updatePhaseHint() { phaseHint.textContent = I.activeDevice === 'pad' ? 'X condense · Y disperse' : 'Q condense · E disperse'; }
updatePhaseHint(); I.onDeviceChange(updatePhaseHint);

const techCd = {};
function tech(name, color = '#9fe6ff') {
  const now = performance.now();
  if (techCd[name] && now - techCd[name] < 5000) return;
  techCd[name] = now; hud.toast(name, color);
}

// Ctrl is ROOT: protect against Ctrl+W / Ctrl+S / Ctrl+D etc. while playing
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && hud.started && !hud.paused && /^(Key[A-Z]|Space|Digit\d)$/.test(e.code)) e.preventDefault();
}, { capture: true });
window.addEventListener('beforeunload', (e) => {
  if (hud.started && !hud.paused && (I.key('ControlLeft') || I.key('ControlRight'))) { e.preventDefault(); e.returnValue = ''; }
});

/* ------------------------------------------------------------------ audio */
const waterLoop = sfx.loop('water');
const humLoop = sfx.loop('hum');

/* ------------------------------------------------------------------ fx helpers */
function splash(p, n, speed, color = 0xcfeeff, size = 0.35) {
  for (let k = 0; k < n; k++) {
    _ev.set((Math.random() - 0.5) * speed, Math.random() * speed * 0.9 + 1, (Math.random() - 0.5) * speed);
    dust.emit({ pos: p, vel: _ev, color, size: size * (0.6 + Math.random() * 0.8), life: 0.5 + Math.random() * 0.4, drag: 1.2, gravity: -14, alpha: 0.85 });
  }
}
function steam(p, n, size = 1.6) {
  for (let k = 0; k < n; k++) {
    _ev.set((Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2);
    dust.emit({ pos: p, vel: _ev, color: 0xf0f4f8, size: size * (0.6 + Math.random() * 0.8), life: 0.9 + Math.random() * 0.6, drag: 1.5, gravity: 0.5, alpha: 0.4, grow: 2 });
  }
}
function sparkle(p, n, color = 0xcff6ff) {
  for (let k = 0; k < n; k++) {
    _ev.set((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3);
    fx.emit({ pos: p, vel: _ev, color, size: 0.25 + Math.random() * 0.2, life: 0.4 + Math.random() * 0.3, drag: 2, gravity: -2 });
  }
}

/* ------------------------------------------------------------------ physics listeners */
let splashBudget = 0;
world.onStatic((b, speed, n, kind) => {
  const ud = b.userData;
  if (ud.fire) { explodeFireball(b); return; }
  if (!ud.water || ud.frozen) return;
  if (ud.st === ICE) {
    if (!ud.held) ud.stick = true;
    if (speed > 6 && splashBudget-- > 0) { sparkle(b.pos, 3); sfx.play('ice', { vol: Math.min(0.5, speed / 40), pitch: 0.9 + Math.random() * 0.3, minGap: 0.05 }); }
    return;
  }
  if (ud.st === LIQUID && speed > 4.5 && splashBudget-- > 0) {
    splash(b.pos, 3 + Math.min(6, speed * 0.25) | 0, Math.min(7, speed * 0.4));
    sfx.play('splash', { vol: Math.min(0.55, speed / 35), pitch: 0.8 + Math.random() * 0.5, minGap: 0.045 });
  }
});
world.onContact((a, b) => {
  const ua = a.userData, ub = b.userData;
  if (ua.water && ub.water) {
    if (ua.st === ICE && !ua.frozen && !ua.held && ub.frozen) ua.stick = true;
    if (ub.st === ICE && !ub.frozen && !ub.held && ua.frozen) ub.stick = true;
  }
});

/* ------------------------------------------------------------------ state */
const focus = V(0, 1.3, 4), focusPrev = focus.clone(), focusVel = V(), rawFocus = V();
let height = 1.3, targetH = 1.3, strained = false, focusMode = 'mouse';
const padOff = V(0, 0, -4), padVel = V(); let padHoldT = 0;
let lastNdcX = 0, lastNdcY = 0;
let kPull = 0, kPush = 0, pullF = 0, pushF = 0, prevPush = 0, prevPull = 0;
let rooted = false, wasRooted = false, rootVis = 0, spouting = false;
let hp = 100, hpRegenT = 0;
let underCount = 0, spoutN = 0, heldN = 0, frozenN = 0, mistN = 0, iceN = 0;
let IR = 3, shieldF = 0, domState = LIQUID, domFrac = 0;
let moveSum = 0, pushedN = 0, rumbleT = 0, lastNow = performance.now(), rdt = 1 / 60;
let stateCounts = [0, 0, 0];
const cohList = [];

/* ------------------------------------------------------------------ main update */
G.update = (dt, t) => {
  const now = performance.now();
  rdt = Math.min(1 / 30, Math.max(1e-4, (now - lastNow) / 1000)); lastNow = now;
  splashBudget = 8;

  /* --- verbs: pressure --- */
  const P = I.pad;
  kPull = I.mouse.buttons[2] ? Math.min(1, kPull + rdt / 0.25) : 0;
  kPush = I.mouse.buttons[0] ? Math.min(1, kPush + rdt / 0.25) : 0;
  pullF = Math.max(kPull, P.lt);
  pushF = Math.max(kPush, Math.pow(P.rt, 1.15));
  rooted = I.key('ControlLeft') || I.key('ControlRight') || I.key('KeyC') || I.btn(PAD.B);
  const rootMul = rooted ? 2 : 1;
  const pulling = pullF > 0.03, pushing = pushF > 0.03;
  const pushStart = pushing && prevPush <= 0.03, pullStart = pulling && prevPull <= 0.03;
  prevPush = pushF; prevPull = pullF;

  /* --- focus point --- */
  if (I.mouse.ndcX !== lastNdcX || I.mouse.ndcY !== lastNdcY || I.mouse.wheel !== 0) {
    focusMode = 'mouse'; lastNdcX = I.mouse.ndcX; lastNdcY = I.mouse.ndcY;
  }
  if (P.rmag > 0.05 || I.btnPressed(PAD.RS)) {
    if (focusMode !== 'pad') { padOff.subVectors(focus, player.feet).setY(0); padVel.set(0, 0, 0); }
    focusMode = 'pad';
  }
  targetH -= I.mouse.wheel * 0.5;
  let hIn = 0;
  if (I.btn(PAD.RB) || I.btn(PAD.UP)) hIn += 1;
  if (I.btn(PAD.LB) || I.btn(PAD.DOWN)) hIn -= 1;
  targetH += hIn * 4.5 * rdt;
  if (I.btnPressed(PAD.RS)) {
    player.forward(padOff).multiplyScalar(3.2); padVel.set(0, 0, 0); targetH = 1.3;
    rings.spawn(_a.set(player.feet.x + padOff.x, 0.05, player.feet.z + padOff.z), { color: 0x9fe6ff, maxRadius: 1.2, life: 0.3 });
  }
  targetH = clamp(targetH, H_MIN, H_MAX);
  height += (targetH - height) * Math.min(1, rdt * 14);
  if (focusMode === 'mouse') {
    cam.screenToPlane(I.mouse.ndcX, I.mouse.ndcY, height, rawFocus);
  } else {
    const mag = P.rmag;
    if (mag > 0) cam.moveDir({ x: P.rx / mag, y: -P.ry / mag }, _a); else _a.set(0, 0, 0);
    padHoldT = mag > 0.85 ? padHoldT + rdt : 0;
    const spd = 15 * Math.pow(mag, 1.7) * (1 + 0.9 * Math.min(1, padHoldT / 0.45));
    _a.multiplyScalar(spd);
    padVel.lerp(_a, Math.min(1, (mag > 0 ? 16 : 30) * rdt));
    padOff.addScaledVector(padVel, rdt);
    const pl = padOff.length(); if (pl > REACH - 0.5) padOff.multiplyScalar((REACH - 0.5) / pl);
    rawFocus.set(player.feet.x + padOff.x, height, player.feet.z + padOff.z);
  }
  player.chest(_chest);
  _a.subVectors(rawFocus, _chest);
  const fl = _a.length();
  strained = fl > REACH;
  focus.copy(_chest).addScaledVector(_a, strained ? REACH / fl : 1);
  _b.subVectors(focus, focusPrev).multiplyScalar(1 / rdt);
  focusVel.lerp(_b, Math.min(1, rdt * 18));
  focusPrev.copy(focus);
  const focusSpeed = focusVel.length();

  /* --- player --- */
  const mv = I.moveVector();
  cam.moveDir(mv, _wish);
  if (rooted) _wish.set(0, 0, 0);
  _a.subVectors(focus, player.feet); player.faceDir(_a);
  player.update(dt, _wish, { faceMove: false, speedMul: spouting ? 0.6 : 1 });
  player.setArmTarget('L', focus); player.setArmTarget('R', focus);
  if (rooted && !wasRooted) {
    sfx.play('thud', { vol: 0.5, pitch: 0.8 });
    rings.spawn(_a.copy(player.feet).setY(player.feet.y + 0.05), { color: 0xffd27a, maxRadius: 2.2, life: 0.35 });
    for (let k = 0; k < 10; k++) { _ev.set((Math.random() - 0.5) * 5, Math.random() * 1.5, (Math.random() - 0.5) * 5); dust.emit({ pos: player.feet, vel: _ev, color: 0x9a8a70, size: 0.6, life: 0.6, drag: 3, gravity: -4, alpha: 0.6 }); }
    I.rumble(0.5, 0.2, 90);
  }
  wasRooted = rooted;

  // jump / spout
  const jumpPressed = I.keyPressed('Space') || I.btnPressed(PAD.A);
  const jumpHeld = I.key('Space') || I.btn(PAD.A);
  if (jumpPressed) {
    if (underCount >= 8 && !rooted) {
      spouting = true; tech('WATER SPOUT', '#7fd8ff');
      sfx.play('splash', { vol: 0.7, pitch: 0.6 }); sfx.play('whoosh', { vol: 0.5, pitch: 0.7 });
      rings.spawn(_a.copy(player.feet).setY(0.06), { color: 0x7fd8ff, maxRadius: 3, life: 0.5 });
    } else if (!rooted && player.jump(9.5)) sfx.play('whoosh', { vol: 0.25, pitch: 1.4 });
  }
  if (spouting && (!jumpHeld || (spoutN < 5 && underCount < 5))) spouting = false;
  if (spouting) {
    const n = Math.max(spoutN, underCount);
    const Hmax = Math.min(9, 1 + n * 0.12);
    const tv = clamp((Hmax - player.feet.y) * 3.5, -3, 11);
    player.body.vel.y += (tv - player.body.vel.y) * Math.min(1, dt * 8) + 22 * dt;
    if (Math.random() < 0.8) splash(_a.copy(player.feet).setY(Math.max(0.1, player.feet.y - 0.2)), 2, 4, 0xdff4ff, 0.45);
  }

  /* --- draw new water out of sources --- */
  IR = (2.4 + 1.6 * pullF) * (rooted ? 1.2 : 1);
  let drew = 0;
  for (const s of sources) {
    s.amount = Math.min(s.cap, s.amount + s.regen * dt);
    if (!pulling || waters.length >= MAX_WATER || s.amount < 1) { s.acc = 0; continue; }
    const dxz = Math.hypot(focus.x - s.pos.x, focus.z - s.pos.z);
    if (dxz > s.r + IR * 0.9 || focus.y - s.top > IR + 2.5) { s.acc = 0; continue; }
    s.acc += dt * 40 * pullF * rootMul;
    while (s.acc >= 1 && waters.length < MAX_WATER && s.amount >= 1) {
      s.acc -= 1; s.amount -= 1; drew++;
      // spawn on the side of the source nearest the focus
      const ang = Math.atan2(focus.z - s.pos.z, focus.x - s.pos.x) + (Math.random() - 0.5) * 2.2;
      const rad = Math.sqrt(Math.random()) * s.r * 0.8;
      _a.set(s.pos.x + Math.cos(ang) * rad, s.top + 0.15, s.pos.z + Math.sin(ang) * rad);
      _b.subVectors(focus, _a).normalize().multiplyScalar(5); _b.y += 3;
      const nb = spawnWater(_a, _b);
      if (nb) { nb.userData.ctrl = 1.5; if (Math.random() < 0.4) splash(_a, 2, 3); }
    }
  }
  if (drew > 0) {
    sfx.play('splash', { vol: 0.25, pitch: 1.3 + Math.random() * 0.3, minGap: 0.08 });
    if (pushing) tech('WATER CANNON', '#5fd8ff');
  }

  /* --- push direction & context --- */
  _D.subVectors(focus, _chest);
  const dLen = _D.length();
  if (dLen < 1.2) player.forward(_D); else _D.multiplyScalar(1 / dLen);
  _perp.crossVectors(_D, UP); if (_perp.lengthSq() < 1e-4) _perp.set(1, 0, 0); _perp.normalize();
  _pv.copy(player.body.vel).multiplyScalar(1.15);
  const pushSpeed = (8 + 24 * pushF) * rootMul;
  const pushK = 1 - Math.exp(-12 * dt);
  shieldF = clamp((2.8 - focus.distanceTo(_chest)) / 1.2, 0, 1);
  const r2 = IR * IR, rMist2 = (IR * 1.6) * (IR * 1.6);
  const pf = player.feet;

  /* --- per-body control --- */
  heldN = 0; frozenN = 0; mistN = 0; iceN = 0; underCount = 0; spoutN = 0; moveSum = 0; pushedN = 0;
  stateCounts[0] = stateCounts[1] = stateCounts[2] = 0;
  let pushedIce = 0, pushedMist = 0, unfroze = 0, w = 0;
  const blobR = 0.32 * Math.cbrt(Math.max(1, waters.length * 0.4));
  for (let i = 0; i < waters.length; i++) {
    const b = waters[i];
    if (!b.alive) continue;
    waters[w++] = b;
    const ud = b.userData, p = b.pos, v = b.vel, st = ud.st;
    ud.hitCd -= dt; ud.thrown -= dt;
    const dx = p.x - focus.x, dy = p.y - focus.y, dz = p.z - focus.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const inR = d2 < r2;

    // capture / hold
    if (pulling) {
      if (inR) {
        if (ud.frozen) { if (pullF > 0.3) { unfreeze(b); unfroze++; ud.ctrl = 1.5; } }
        else ud.ctrl = 1.5;
      }
      if (ud.ctrl > 0 && d2 > 150) ud.ctrl = 0;
    } else ud.ctrl -= dt;
    ud.held = pulling && ud.ctrl > 0 && !ud.frozen;

    // spout column capture
    ud.spout = false;
    if (spouting && !ud.frozen && st !== MIST) {
      const sx = p.x - pf.x, sz = p.z - pf.z;
      if (sx * sx + sz * sz < 9 && p.y < pf.y + 1.5) { ud.spout = true; spoutN++; }
    }

    if (ud.frozen) {
      frozenN++;
      ud.frozenT += dt;
      if (ud.frozenT > 32 && Math.random() < dt * 2) { _ev.set(0, -1, 0); dust.emit({ pos: p, vel: _ev, color: 0x9fdcff, size: 0.18, life: 0.5, gravity: -10, alpha: 0.8 }); }
      if (ud.frozenT > 36) { unfreeze(b); setState(b, LIQUID); }
      if (inR || ud.ctrl > 0) stateCounts[ICE]++;
      continue;
    }

    // pull spring (or spout column / shield orbit)
    const sp = SP[st];
    if (ud.spout) {
      const ang = t * 5 + ud.seed * 6.283;
      const tx = pf.x + Math.cos(ang) * 0.45, tz = pf.z + Math.sin(ang) * 0.45;
      const ty = Math.max(0.2, pf.y * (0.1 + 0.85 * ud.seed) - 0.15);
      const k = 50, c = 9;
      v.x += ((tx - p.x) * k - (v.x - player.body.vel.x) * c) * dt;
      v.y += ((ty - p.y) * k - (v.y - player.body.vel.y) * c) * dt;
      v.z += ((tz - p.z) * k - (v.z - player.body.vel.z) * c) * dt;
      b.gravityScale = 0;
    } else if (ud.held) {
      heldN++;
      let tx = focus.x + ud.ox * blobR, ty = focus.y + ud.oy * blobR * 0.8, tz = focus.z + ud.oz * blobR;
      if (shieldF > 0) {
        const ang = t * 2.4 + ud.seed * 6.283;
        const rr = 1.45 + 0.3 * ud.ox;
        tx += (_chest.x + Math.cos(ang) * rr - tx) * shieldF;
        ty += (_chest.y - 0.25 + ud.oy * 0.9 - ty) * shieldF;
        tz += (_chest.z + Math.sin(ang) * rr - tz) * shieldF;
      }
      const stiff = st === MIST ? 9 : st === ICE ? 40 : 30;
      const k = stiff * (0.35 + 0.65 * pullF) * rootMul * (1 + shieldF * 0.6);
      const c = 2 * Math.sqrt(k) * (st === ICE ? 0.9 : st === MIST ? 1 : 0.55);
      const fvx = focusVel.x * 0.8, fvy = focusVel.y * 0.8, fvz = focusVel.z * 0.8;
      let ax = (tx - p.x) * k - (v.x - fvx) * c;
      let ay = (ty - p.y) * k - (v.y - fvy) * c;
      let az = (tz - p.z) * k - (v.z - fvz) * c;
      const am = Math.sqrt(ax * ax + ay * ay + az * az), cap = 160 * rootMul;
      if (am > cap) { const s = cap / am; ax *= s; ay *= s; az *= s; }
      v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
      b.gravityScale = sp.g * (1 - Math.min(1, pullF * 1.5));
    } else {
      b.gravityScale = sp.g;
    }

    // push: velocity-target along player→focus (+footwork, +focus sweep)
    if (pushing && d2 < 400 && (ud.ctrl > 0 || d2 < (st === MIST ? rMist2 : r2))) {
      let doPush = true;
      if (ud.held) {
        // pull + push together: only the front of the mass is expelled (cannon), the rest stays gathered
        const proj = dx * _D.x + dy * _D.y + dz * _D.z;
        if (proj < 0.35 && shieldF < 0.5) doPush = false; else { ud.held = false; heldN--; }
      }
      if (doPush) {
        const mul = st === MIST ? 0.55 : st === ICE ? 1.25 : 1;
        const s = pushSpeed * mul;
        let tvx = _D.x * s + _pv.x + focusVel.x * 0.6;
        let tvy = _D.y * s + _pv.y * 0.5 + focusVel.y * 0.6;
        let tvz = _D.z * s + _pv.z + focusVel.z * 0.6;
        if (st === MIST) { // wide, fanning push
          const sp2 = (ud.seed - 0.5) * s * 1.1;
          tvx += _perp.x * sp2; tvz += _perp.z * sp2; tvy += ud.oy * s * 0.3;
          pushedMist++;
        }
        if (st === ICE) pushedIce++;
        v.x += (tvx - v.x) * pushK; v.y += (tvy - v.y) * pushK; v.z += (tvz - v.z) * pushK;
        // freshly pushed water stays "yours" for ~1 s (steer it, freeze it mid-flight, recall it)
        if (pulling) ud.ctrl = 0; else if (ud.thrown <= 0) ud.ctrl = Math.max(ud.ctrl, 1.0);
        ud.thrown = 1.4;
        pushedN++;
        b.gravityScale = sp.g;
      }
    }

    const spd2 = v.x * v.x + v.y * v.y + v.z * v.z;
    const spd = Math.sqrt(spd2);
    moveSum += spd;

    // ground friction for loose water (low while thrown so waves can slide)
    if (b.grounded && !ud.held && st !== MIST) {
      const f = Math.max(0, 1 - (ud.thrown > 0 ? 0.5 : 4.5) * dt);
      v.x *= f; v.z *= f;
    }
    // released ice freezes when it comes to rest or lands
    if (st === ICE) {
      iceN++;
      if (!ud.held && !ud.spout) {
        ud.rest = spd < 0.8 ? ud.rest + dt : 0;
        if ((ud.stick && ud.thrown < 1.2) || ud.rest > 0.4 || (b.grounded && spd < 3 && ud.thrown < 1.2)) freeze(b);
      } else ud.stick = false;
    }
    // loose mist rains back down after a while (material is conserved)
    if (st === MIST) {
      mistN++;
      if (!ud.held) { ud.idle += dt; if (ud.idle > 10 + ud.seed * 3) setState(b, LIQUID); } else ud.idle = 0;
    }
    // loose liquid that lands in a pool flows back into it
    if (st === LIQUID && !ud.held && ud.ctrl <= 0 && p.y < 0.7 && spd < 8) {
      for (const s of sources) {
        if (s.kind !== 'pool') continue;
        const ax = p.x - s.pos.x, az = p.z - s.pos.z;
        if (ax * ax + az * az < s.r * s.r * 0.8) { b.alive = false; s.amount = Math.min(s.cap, s.amount + 1); w--; break; }
      }
      if (!b.alive) continue;
    }
    // water under the player's feet (spout fuel)
    if (st !== MIST) {
      const ux = p.x - pf.x, uz = p.z - pf.z;
      if (ux * ux + uz * uz < 4 && p.y < pf.y + 1.2 && p.y > pf.y - 9) underCount++;
    }
    if (inR || ud.ctrl > 0) stateCounts[st]++;
  }
  waters.length = w;
  if (unfroze > 0) { sfx.play('crack', { vol: 0.5, pitch: 1.3 }); sparkle(focus, 8); }

  /* --- cohesion: nearby liquid attracts slightly so it reads as a mass --- */
  cohList.length = 0;
  for (const b of waters) if (!b.userData.frozen && b.userData.st === LIQUID) cohList.push(b);
  const COH = 7 * dt;
  for (let i = 0; i < cohList.length; i++) {
    const a = cohList[i], pa = a.pos;
    for (let j = i + 1; j < cohList.length; j++) {
      const c = cohList[j], pc = c.pos;
      const dx = pc.x - pa.x; if (dx > 1 || dx < -1) continue;
      const dz = pc.z - pa.z; if (dz > 1 || dz < -1) continue;
      const dy = pc.y - pa.y;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 1 || d2 < 0.3) continue;
      const d = Math.sqrt(d2);
      const f = COH * (1 - (d - 0.55) / 0.45) / d;
      a.vel.x += dx * f; a.vel.y += dy * f; a.vel.z += dz * f;
      c.vel.x -= dx * f; c.vel.y -= dy * f; c.vel.z -= dz * f;
    }
  }

  /* --- condense / disperse --- */
  const cond = I.keyPressed('KeyQ') || I.btnPressed(PAD.X);
  const disp = I.keyPressed('KeyE') || I.btnPressed(PAD.Y);
  if (cond || disp) changeState(cond ? 1 : -1, pulling);

  /* --- push / pull feedback --- */
  if (pushStart) {
    sfx.play('whoosh', { vol: 0.35 + 0.3 * Math.min(1, pushedN / 40), pitch: 0.8 + Math.random() * 0.2 });
    rings.spawn(focus, { color: 0xffd8a0, maxRadius: 1.6 + pushF * 2, life: 0.3, normal: _D, opacity: 0.6 });
    if (pushedN > 4) cam.shake(0.06 + Math.min(0.2, pushedN / 300));
  }
  if (pullStart) rings.spawn(focus, { color: 0x7fd8ff, maxRadius: IR, life: 0.25, opacity: 0.35 });
  if (pushing && pushedIce >= 4) tech('ICE SPIKES', '#bff0ff');
  if (pushing && pushedMist >= 10) tech('MIST SCREEN', '#eef4ff');
  if (pulling && shieldF > 0.6 && heldN >= 10) tech('WATER SHIELD', '#7fd8ff');
  if (pulling && heldN >= 8 && focusSpeed > 16 && shieldF < 0.3) tech('WATER WHIP', '#5fd8ff');

  // rumble scales with how much water you're moving
  rumbleT -= rdt;
  if (rumbleT <= 0 && I.activeDevice === 'pad' && (pulling || pushing)) {
    rumbleT = 0.1;
    const amt = Math.min(1, (heldN + pushedN) / 90);
    I.rumble(amt * pushF * 0.8 + 0.05, amt * pullF * 0.6 + 0.04, 130);
  }

  /* --- fire spirit & fireballs --- */
  updateSpirit(dt, t);
  updateFireballs(dt);

  /* --- water vs dummies / spirit --- */
  waterHits(dt);

  // player HP regen
  hpRegenT -= dt;
  if (hpRegenT <= 0) hp = Math.min(100, hp + 6 * dt);
};

/* ------------------------------------------------------------------ condense / disperse */
function changeState(dir, pulling) {
  let n = 0, froze = 0, toMist = 0, toLiquid = 0;
  const r2 = (IR + 0.5) * (IR + 0.5);
  for (const b of waters) {
    const ud = b.userData;
    if (!(ud.ctrl > 0 || b.pos.distanceToSquared(focus) < r2)) continue;
    if (ud.frozen) {
      if (dir < 0) { unfreeze(b); setState(b, LIQUID); n++; toLiquid++; }
      continue;
    }
    const ns = clamp(ud.st + dir, 0, 2);
    if (ns === ud.st) continue;
    setState(b, ns); n++;
    if (ns === ICE) {
      if (!(pulling && ud.ctrl > 0)) { freeze(b); froze++; if (froze < 30 && Math.random() < 0.5) sparkle(b.pos, 2); }
    } else if (ns === MIST) { toMist++; if (Math.random() < 0.5) steam(b.pos, 1, 1.2); b.vel.y += 1.5; }
    else toLiquid++;
  }
  if (n === 0) {
    sfx.play('pop', { vol: 0.4, pitch: 0.6 });
    rings.spawn(focus, { color: 0x888888, maxRadius: IR, life: 0.25, opacity: 0.3 });
    return;
  }
  const target = dir > 0 ? (froze > 0 || toLiquid === 0 ? ICE : LIQUID) : (toMist > 0 ? MIST : LIQUID);
  rings.spawn(focus, { color: STATE_HEX[target], maxRadius: IR + 0.6, life: 0.4, opacity: 0.7 });
  if (target === ICE) {
    sfx.play('ice', { vol: 0.8, pitch: 1 }); sfx.play('crack', { vol: 0.35, pitch: 1.6 });
    sparkle(focus, 14);
    if (froze >= 12) tech('ICE WALL', '#bff0ff');
  } else if (target === MIST) { sfx.play('whoosh', { vol: 0.35, pitch: 1.8 }); steam(focus, 10, 2); }
  else sfx.play('splash', { vol: 0.45, pitch: 1.1 });
  I.rumble(0.25, 0.35, 90);
}

/* ------------------------------------------------------------------ fire spirit */
function updateSpirit(dt, t) {
  const s = spirit;
  if (s.dead > 0) {
    s.dead -= dt; spiritG.visible = false;
    if (s.dead <= 0) {
      const a = Math.random() * Math.PI * 2;
      s.pos.set(Math.cos(a) * 30, 2.4, Math.sin(a) * 30); s.hp = s.maxHp; s.vel.set(0, 0, 0); s.fireT = 3;
      spiritG.visible = true;
      hud.toast('A fire spirit appears', '#ffb070');
    }
    return;
  }
  const chest = player.chest(_c);
  const dx = chest.x - s.pos.x, dz = chest.z - s.pos.z, dist = Math.hypot(dx, dz) || 1;
  const want = dist > 9 ? 1.7 : dist < 6 ? -1.2 : 0;
  s.vel.x += (dx / dist * want - s.vel.x) * Math.min(1, dt * 1.2);
  s.vel.z += (dz / dist * want - s.vel.z) * Math.min(1, dt * 1.2);
  s.pos.x += s.vel.x * dt; s.pos.z += s.vel.z * dt;
  s.pos.y += ((2.4 + Math.sin(t * 2.1) * 0.3) - s.pos.y) * Math.min(1, dt * 3);
  const r = Math.hypot(s.pos.x, s.pos.z); if (r > 37) { s.pos.x *= 37 / r; s.pos.z *= 37 / r; }
  // mist between spirit and player blinds it
  let mistBlock = 0;
  const sx = chest.x - s.pos.x, sy = chest.y - s.pos.y, sz = chest.z - s.pos.z, sl2 = sx * sx + sy * sy + sz * sz;
  for (const b of waters) {
    if (b.userData.st !== MIST) continue;
    const px = b.pos.x - s.pos.x, py = b.pos.y - s.pos.y, pz = b.pos.z - s.pos.z;
    const tt = clamp((px * sx + py * sy + pz * sz) / sl2, 0, 1);
    const qx = px - sx * tt, qy = py - sy * tt, qz = pz - sz * tt;
    if (qx * qx + qy * qy + qz * qz < 2.6) { mistBlock++; if (mistBlock >= 4) break; }
  }
  const wasBlind = s.blind;
  s.blind = mistBlock >= 4;
  if (!s.blind) s.lastSeen.copy(chest);
  if (s.blind && !wasBlind) floatText(_a.copy(s.pos).setY(s.pos.y + 1), '?!', { color: '#ffd27a', size: 22 });
  // fire
  s.fireT -= dt;
  if (s.fireT <= 0 && dist < 28) {
    s.fireT = 2.4 + Math.random() * 1.2;
    _a.copy(s.blind ? s.lastSeen : chest);
    if (s.blind) { _a.x += (Math.random() - 0.5) * 7; _a.z += (Math.random() - 0.5) * 7; }
    _b.subVectors(_a, s.pos).normalize().multiplyScalar(7.5);
    const m = new THREE.Mesh(fbGeo, fbMat); scene.add(m);
    const fb = world.add(new Body({ pos: s.pos, vel: _b, radius: 0.35, mass: 2, gravityScale: 0, drag: 0, restitution: 0.3, life: 8, mesh: m, userData: { fire: true } }));
    fb.pos.addScaledVector(_b, 0.12);
    fireballs.push(fb);
    sfx.play('fire', { vol: 0.5, pitch: 1.2 });
  }
  // visuals
  if (s.flash > 0) s.flash -= dt;
  spiritG.position.copy(s.pos);
  spiritG.rotation.y = Math.atan2(dx, dz);
  const k = 0.75 + 0.25 * (s.hp / s.maxHp);
  spCore.scale.setScalar(k * (1 + Math.sin(t * 13) * 0.05));
  spShell.scale.setScalar(k * (1 + Math.sin(t * 7) * 0.08));
  spCoreMat.color.setHex(s.flash > 0 ? 0xffffff : 0xffd27a);
  spLight.intensity = 14 + Math.sin(t * 17) * 4;
  for (let i = 0; i < 2; i++) {
    _ev.set((Math.random() - 0.5) * 1.2, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2);
    _ep.set(s.pos.x + (Math.random() - 0.5) * 0.8, s.pos.y + (Math.random() - 0.3) * 0.6, s.pos.z + (Math.random() - 0.5) * 0.8);
    fx.emit({ pos: _ep, vel: _ev, color: Math.random() < 0.5 ? 0xff7a2a : 0xffc04a, size: 0.8 + Math.random() * 0.6, life: 0.45, drag: 1, gravity: 2, grow: 0.3 });
  }
  const f = Math.max(0, s.hp / s.maxHp);
  spBar.scale.x = Math.max(0.001, f); spBar.position.x = -(1 - f) * 0.6;
  spBarG.quaternion.copy(G.camera.quaternion).premultiply(_q.copy(spiritG.quaternion).invert());
}
function damageSpirit(dmg, p) {
  const s = spirit;
  if (s.dead > 0) return;
  s.hp -= dmg; s.flash = 0.1;
  floatText(p, Math.max(1, Math.round(dmg)).toString(), { color: '#9fe6ff', size: 14 + Math.min(20, dmg * 0.6) });
  if (s.hp <= 0) {
    s.dead = 6;
    steam(s.pos, 40, 3); sparkle(s.pos, 20, 0xffa040);
    sfx.play('fire', { vol: 0.8, pitch: 0.5 }); sfx.play('splash', { vol: 0.8, pitch: 0.6 });
    hud.toast('SPIRIT EXTINGUISHED', '#9fe6ff');
    cam.shake(0.3); G.hitStop = 0.08; I.rumble(0.8, 0.6, 250);
    for (const fb of fireballs) if (fb.alive) explodeFireball(fb);
  }
}
function explodeFireball(fb) {
  if (!fb.alive) return;
  fb.alive = false;
  for (let k = 0; k < 14; k++) {
    _ev.set((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6);
    fx.emit({ pos: fb.pos, vel: _ev, color: Math.random() < 0.5 ? 0xff7a2a : 0xffd04a, size: 0.6 + Math.random() * 0.5, life: 0.4, drag: 2, gravity: 2 });
  }
  sfx.play('fire', { vol: 0.35, pitch: 0.9, minGap: 0.05 });
}
function updateFireballs(dt) {
  const chest = player.chest(_c);
  let w = 0;
  for (let i = 0; i < fireballs.length; i++) {
    const fb = fireballs[i];
    if (!fb.alive) continue;
    fireballs[w++] = fb;
    _ev.set((Math.random() - 0.5) * 0.6, 0.8, (Math.random() - 0.5) * 0.6);
    fx.emit({ pos: fb.pos, vel: _ev, color: Math.random() < 0.5 ? 0xff6a1a : 0xffb040, size: 0.9, life: 0.35, drag: 1, gravity: 1, grow: 0.2 });
    // vs water: liquid / mist extinguish (becoming steam), ice blocks (and chips)
    let hit = null;
    for (const b of waters) {
      const dx = b.pos.x - fb.pos.x, dy = b.pos.y - fb.pos.y, dz = b.pos.z - fb.pos.z;
      const rr = b.userData.st === MIST ? 1.0 : 0.72;
      if (dx * dx + dy * dy + dz * dz < rr * rr) { hit = b; break; }
    }
    if (hit) {
      const ud = hit.userData;
      if (ud.st === ICE) {
        if (ud.frozen) unfreeze(hit);
        setState(hit, LIQUID);
        sparkle(fb.pos, 10); sfx.play('ice', { vol: 0.6, pitch: 0.8 }); sfx.play('crack', { vol: 0.4 });
        floatText(fb.pos, 'BLOCKED', { color: '#bff0ff', size: 15 });
      } else {
        setState(hit, MIST); hit.vel.y += 2;
        steam(fb.pos, 14, 1.8);
        sfx.play('fire', { vol: 0.4, pitch: 0.45 }); sfx.play('splash', { vol: 0.35, pitch: 1.6 });
        floatText(fb.pos, 'TSSS', { color: '#e8f1ff', size: 14 });
      }
      fb.alive = false;
      continue;
    }
    // vs player
    const px = chest.x - fb.pos.x, py = (chest.y - 0.3) - fb.pos.y, pz = chest.z - fb.pos.z;
    if (px * px + py * py + pz * pz < 0.95 * 0.95) {
      hp -= 14; hpRegenT = 3;
      player.hitFlash = 0.25;
      if (!rooted) { _a.copy(fb.vel).setY(0).normalize().multiplyScalar(7); _a.y = 3.5; player.knock(_a); }
      else floatText(_a.copy(chest).setY(chest.y + 0.8), 'ROOTED', { color: '#ffd27a', size: 13 });
      floatText(chest, '-14', { color: '#ff7a5a', size: 18 });
      cam.shake(0.35); G.hitStop = 0.04; I.rumble(0.8, 0.5, 200);
      sfx.play('thud', { vol: 0.6 });
      explodeFireball(fb);
      if (hp <= 0) { hp = 100; hud.toast('SCORCHED — try a shield or mist', '#ff8a5a'); }
    }
  }
  fireballs.length = w;
}

/* ------------------------------------------------------------------ water vs targets */
const DMG = [0.03, 0.08, 0.45];      // damage per m/s of impact, per body
const IMPK = [1.2, 0.45, 0.45];      // impulse per (m/s * mass)
const SPDMG = [0.12, 0.22, 0.3];     // vs fire spirit (water is super-effective)
function waterHits(dt) {
  const list = dummies.list;
  const s = spirit, sAlive = s.dead <= 0;
  for (const b of waters) {
    const ud = b.userData;
    if (ud.frozen || ud.hitCd > 0 || ud.spout) continue;
    const v = b.vel;
    const sp2 = v.x * v.x + v.y * v.y + v.z * v.z;
    if (sp2 < 9) continue;
    const p = b.pos;
    if (sp2 >= 25) {
      for (const d of list) {
        if (d.dead > 0) continue;
        const dx0 = p.x - d.pos.x, dz0 = p.z - d.pos.z;
        if (dx0 > 1 || dx0 < -1 || dz0 > 1 || dz0 < -1) continue;
        const cy = Math.max(d.pos.y + 0.3, Math.min(p.y, d.pos.y + 2.1));
        _a.set(dx0, p.y - cy, dz0);
        const rr = d.radius + b.radius;
        const dist2 = _a.lengthSq();
        if (dist2 > rr * rr) continue;
        const dist = Math.sqrt(dist2) || 0.001;
        _a.multiplyScalar(1 / dist);
        const vn = (v.x - d.vel.x) * _a.x + (v.y - d.vel.y) * _a.y + (v.z - d.vel.z) * _a.z;
        p.addScaledVector(_a, rr - dist);
        if (vn > -2) continue;
        const speed = -vn;
        d._dmg += speed * DMG[ud.st];
        d._imp.addScaledVector(v, b.mass * IMPK[ud.st]);
        v.addScaledVector(_a, -vn * 1.2); v.multiplyScalar(ud.st === ICE ? 0.5 : 0.35);
        ud.hitCd = 0.25;
        if (splashBudget-- > 0) { if (ud.st === ICE) sparkle(p, 4); else splash(p, 4, 5); }
        break;
      }
    }
    if (sAlive && ud.hitCd <= 0) {
      const dx = p.x - s.pos.x, dy = p.y - s.pos.y, dz = p.z - s.pos.z;
      if (dx * dx + dy * dy + dz * dz < 1.2 * 1.2) {
        const speed = Math.sqrt(sp2);
        damageSpirit(speed * SPDMG[ud.st], p);
        s.vel.addScaledVector(v, b.mass * 0.05);
        ud.hitCd = 0.3;
        if (ud.st === LIQUID) { setState(b, MIST); steam(p, 4, 1.4); sfx.play('fire', { vol: 0.3, pitch: 0.4, minGap: 0.06 }); }
        v.multiplyScalar(-0.3);
      }
    }
  }
  // flush accumulated hits so a mass reads as one big impact, not 40 tiny ones
  for (const d of list) {
    d._t -= dt;
    if (d._t > 0 || d._dmg < 0.4) { if (d.dead > 0) { d._dmg = 0; d._imp.set(0, 0, 0); } continue; }
    const im = d._imp.length(), cap = 900;
    if (im > cap) d._imp.multiplyScalar(cap / im);
    const dmg = d._dmg;
    dummies.hit(d, d._imp, dmg, dummies.center(d, _b));
    sfx.play('hit', { vol: Math.min(0.9, 0.25 + dmg / 40), pitch: 0.8 + Math.random() * 0.3 });
    if (dmg > 18) { G.hitStop = Math.min(0.09, 0.03 + dmg / 800); cam.shake(Math.min(0.45, dmg / 90)); I.rumble(Math.min(1, dmg / 50), 0.4, 140); }
    d._dmg = 0; d._imp.set(0, 0, 0); d._t = 0.12;
  }
}

/* ------------------------------------------------------------------ late update: collisions w/ ice, render */
let waveN = 0;
G.lateUpdate = (dt, t) => {
  // player vs frozen ice (walls block you; you can stand on them)
  const pb = player.body;
  for (const b of waters) {
    if (!b.userData.frozen) continue;
    const dx0 = pb.pos.x - b.pos.x, dz0 = pb.pos.z - b.pos.z;
    if (dx0 > 1 || dx0 < -1 || dz0 > 1 || dz0 < -1) continue;
    const cy = clamp(b.pos.y, pb.pos.y, pb.pos.y + 0.9);
    _a.set(dx0, cy - b.pos.y, dz0); // ice centre -> closest point on the player's spine
    const rr = player.radius + b.radius;
    const d2 = _a.lengthSq();
    if (d2 > rr * rr) continue;
    const d = Math.sqrt(d2) || 0.001;
    _a.multiplyScalar(1 / d);
    const pen = rr - d;
    if (_a.y > 0.55) { pb.pos.y += pen / Math.max(0.55, _a.y) * 0.9; if (pb.vel.y < 0) pb.vel.y = 0; pb.grounded = true; }
    else { pb.pos.x += _a.x * pen; pb.pos.z += _a.z * pen; const vn = pb.vel.x * _a.x + pb.vel.z * _a.z; if (vn < 0) { pb.vel.x -= _a.x * vn; pb.vel.z -= _a.z * vn; } }
  }
  player._sync(0);
  // stance visuals
  rootVis += ((rooted ? 1 : 0) - rootVis) * Math.min(1, rdt * 12);
  legs.scale.set(1 + rootVis * 0.7, 1 - rootVis * 0.25, 1 + rootVis * 0.35);
  player.group.position.y = player.feet.y - rootVis * 0.12;
  rootRing.position.set(player.feet.x, player.feet.y + 0.04, player.feet.z);
  rootRingMat.opacity = rootVis * (0.55 + 0.25 * Math.sin(t * 10));
  rootRing.scale.setScalar(1 + rootVis * 0.25);

  // camera (leans a little toward the focus)
  _a.subVectors(focus, player.feet).setY(0).multiplyScalar(0.45);
  cam.update(rdt, player.feet, _a);
  engine.followShadow(player.feet);

  renderWater(t);
  renderFocus(t);
  renderSources(t);
  updateHud();

  // audio
  const n = Math.max(1, waters.length - frozenN);
  waterLoop.set(Math.min(1, moveSum / 500) * 0.9, 0.7 + Math.min(1, moveSum / n / 18) * 0.8);
  humLoop.set(pullF * Math.min(1, heldN / 40) * 0.3 + pushF * Math.min(1, pushedN / 40) * 0.15, 0.8 + heldN / 160 + pushF * 0.4);
};

function renderWater(t) {
  let nl = 0, ni = 0, nm = 0;
  waveN = 0;
  for (const b of waters) {
    const ud = b.userData, p = b.pos, v = b.vel;
    const sp = v.length();
    if (ud.st === LIQUID) {
      const r = WR * (ud.held ? 1.62 : 1.45) * (0.92 + 0.16 * Math.sin(t * 9 + ud.seed * 30));
      if (sp > 2.5) {
        _a.copy(v).multiplyScalar(1 / sp); _q.setFromUnitVectors(UP, _a);
        const st = 1 + Math.min(1.3, sp * 0.045);
        _s.set(r / Math.sqrt(st), r * st, r / Math.sqrt(st));
      } else if (b.grounded && !ud.held) { _q.identity(); _s.set(r * 1.45, r * 0.5, r * 1.45); }
      else { _q.identity(); _s.set(r, r, r); }
      _m.compose(p, _q, _s); liqMesh.setMatrixAt(nl, _m);
      _col.copy(ud.held ? COL_HELD : COL_DEEP).lerp(COL_FOAM, clamp((sp - 5) / 22, 0, 0.85));
      liqMesh.setColorAt(nl, _col); nl++;
      if (b.grounded && sp > 9 && ud.thrown > 0) { waveN++; if (Math.random() < 0.35) splash(p, 1, 3, 0xe8f7ff, 0.5); }
    } else if (ud.st === ICE) {
      const r = WR;
      if (!ud.frozen && sp > 4) {
        _a.copy(v).multiplyScalar(1 / sp); _q.setFromUnitVectors(UP, _a);
        _s.set(r * 0.6, r * 2.4, r * 0.6);
      } else { _q.copy(ud.rq); _s.set(r * 1.4, r * 1.55, r * 1.4); }
      _m.compose(p, _q, _s); iceMesh.setMatrixAt(ni, _m);
      _col.copy(ud.frozen ? COL_ICE : COL_ICE_FLY);
      if (ud.frozen && ud.frozenT > 30) _col.lerp(COL_ICE_MELT, clamp((ud.frozenT - 30) / 6, 0, 1));
      iceMesh.setColorAt(ni, _col); ni++;
    } else {
      const r = 0.75 + 0.2 * Math.sin(t * 1.7 + ud.seed * 20);
      _q.identity(); _s.set(r, r * 0.8, r);
      _m.compose(p, _q, _s); mistMesh.setMatrixAt(nm, _m); nm++;
      if (Math.random() < 0.12) {
        _ev.set((Math.random() - 0.5) * 0.6 + v.x * 0.3, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.6 + v.z * 0.3);
        dust.emit({ pos: p, vel: _ev, color: 0xeef5ff, size: 2.6, life: 1.4, drag: 1.2, gravity: 0.05, alpha: 0.2, grow: 1.6 });
      }
    }
  }
  liqMesh.count = nl; iceMesh.count = ni; mistMesh.count = nm;
  liqMesh.instanceMatrix.needsUpdate = true; iceMesh.instanceMatrix.needsUpdate = true; mistMesh.instanceMatrix.needsUpdate = true;
  if (liqMesh.instanceColor) liqMesh.instanceColor.needsUpdate = true;
  if (iceMesh.instanceColor) iceMesh.instanceColor.needsUpdate = true;
  if (waveN >= 10) tech('WAVE', '#5fd8ff');
}

const _retCol = new THREE.Color();
function renderFocus(t) {
  // colour: action > state
  const pulling = pullF > 0.03, pushing = pushF > 0.03;
  if (strained) _retCol.setHex(0xff4d4d);
  else if (pushing) _retCol.setHex(0xffc65a);
  else if (pulling) _retCol.setHex(0x5fd8ff);
  else _retCol.setHex(STATE_HEX[domState]);
  retCoreMat.color.copy(_retCol); retRingMat.color.copy(_retCol);
  reticle.position.copy(focus);
  if (strained) reticle.position.x += (Math.random() - 0.5) * 0.12, reticle.position.z += (Math.random() - 0.5) * 0.12;
  retPivot.quaternion.copy(G.camera.quaternion);
  retRing.rotation.z = t * 2.2; retRing2.rotation.z = -t * 3.1;
  let pulse = 1;
  if (pulling) pulse = 1 - 0.25 * pullF * (0.5 + 0.5 * Math.sin(t * 16));
  if (pushing) pulse = 1 + 0.45 * pushF * (0.5 + 0.5 * Math.sin(t * 20));
  retPivot.scale.setScalar(pulse * (rooted ? 1.2 : 1));
  retGlow.scale.setScalar(1 + (pullF + pushF) * 0.6);
  // stem + shadow
  const ground = engine.surfaceHeight(focus.x, focus.z, focus.y);
  const h = Math.max(0.01, focus.y - ground);
  stem.position.set(focus.x, ground, focus.z); stem.scale.set(1, h, 1);
  stemMat.color.copy(_retCol);
  shadowDisc.position.set(focus.x, ground + 0.025, focus.z);
  shadowDisc.scale.setScalar(0.8 + h * 0.12);
  shadowRing.position.set(focus.x, ground + 0.03, focus.z);
  shadowRing.scale.setScalar(0.8 + h * 0.12);
  shadowRingMat.color.copy(_retCol);
  // influence radius
  infRing.position.copy(focus); infRing.scale.setScalar(IR);
  infRingMat.color.copy(_retCol);
  infRingMat.opacity = 0.25 + 0.35 * Math.max(pullF, pushF);
  infGround.position.set(focus.x, ground + 0.035, focus.z); infGround.scale.setScalar(IR);
  infGroundMat.color.copy(_retCol);
  // tether from hands
  player.hand('L', _a); player.hand('R', _b); _a.add(_b).multiplyScalar(0.5);
  setLine(tether, _a, focus);
  tether.material.color.copy(_retCol);
  tether.material.opacity = 0.15 + 0.5 * Math.max(pullF, pushF);
  strainLine.visible = strained;
  if (strained) setLine(strainLine, focus, rawFocus);
}

function renderSources(t) {
  for (const s of sources) {
    const f = s.amount / s.cap;
    if (s.kind === 'puddle') { s.water.material.opacity = 0.1 + 0.75 * f; s.water.scale.setScalar(0.35 + 0.65 * f); }
    else s.water.position.y = s.lo + (s.hi - s.lo) * f;
  }
}

function updateHud() {
  // dominant state among water under your influence
  const tot = stateCounts[0] + stateCounts[1] + stateCounts[2];
  if (tot > 0) {
    let best = LIQUID;
    for (let i = 0; i < 3; i++) if (stateCounts[i] > stateCounts[best]) best = i;
    domState = best; domFrac = stateCounts[best] / tot;
  } else domFrac = 0;
  mWater.set(heldN / 120); mWater.label(`Water held · ${heldN}`);
  mPull.set(pullF); mPull.label(`Pull ${Math.round(pullF * 100)}%${rooted ? ' ×2' : ''}`);
  mPush.set(pushF); mPush.label(`Push ${Math.round(pushF * 100)}%${rooted ? ' ×2' : ''}`);
  mState.set(tot > 0 ? domFrac : 0); mState.color(STATE_CSS[domState]);
  mState.label(tot > 0 ? `State · ${STATE_NAMES[domState]} (${tot})` : 'State · nothing in reach');
  mHp.set(hp / 100); mHp.label(`HP ${Math.round(hp)}`);
  for (let i = 0; i < 3; i++) pillEls[i].classList.toggle('on', tot > 0 && domState === i);
  const reach = focus.distanceTo(_chest);
  hud.setStatus(
    `Water ${waters.length}/${MAX_WATER} · frozen ${frozenN} · mist ${mistN}<br>` +
    `Focus height ${focus.y.toFixed(1)} m · reach ${reach.toFixed(1)}/${REACH}` +
    `${strained ? ' <b style="color:#ff6a6a">STRAIN</b>' : ''}${rooted ? ' · <b style="color:#ffd27a">ROOTED</b>' : ''}${spouting ? ' · <b style="color:#7fd8ff">SPOUT</b>' : ''}<br>` +
    `Damage dealt ${Math.round(dummies.totalDamage)}${spirit.dead > 0 ? '' : spirit.blind ? ' · spirit <b>blinded</b>' : ''}`);
}

G.start();
