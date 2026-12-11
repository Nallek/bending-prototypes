// Prototype 2 (Expanded) — Spirit Oasis: Full 3D Spatial Bending
// One 3D bending focus + Push / Pull / Depth / Condense / Disperse / Root / Lift across Water, Earth & Fire.
import * as THREE from 'three';
import { bootstrap } from '../core/game.js';
import { Player, floatText } from '../core/actors.js';
import { IsoCam } from '../core/cameras.js';
import { Body } from '../core/physics.js';
import { PAD } from '../core/input.js';
import { buildOasisArena } from './arena.js';
import { makeIceCrystalGeometry, FlowRibbon, createFireMaterial, createLiquidMaterial } from './shaders.js';
import { upgradeDummiesVisuals, createEnemySystem } from './enemies.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const WATER = 'water', EARTH = 'earth', FIRE = 'fire';
const MAX_PARTICLES = 280, REACH = 17, H_MIN = 0.25, H_MAX = 8.5, PR = 0.26;

const ELEM_META = {
  water: {
    label: 'WATER', robe: 0x256aa8, trim: 0x7fd8ff, ribbonA: 0x1e96e8, ribbonB: 0xe6fbff,
    phases: ['MIST', 'LIQUID', 'ICE'],
    phaseCss: ['#eef6ff', '#48b8ff', '#bff4ff'],
    phaseHex: [0xeef6ff, 0x48b8ff, 0xbff4ff],
  },
  earth: {
    label: 'EARTH', robe: 0x4d6b38, trim: 0xe2b872, ribbonA: 0xc29352, ribbonB: 0xfff0c8,
    phases: ['SAND', 'ROCK', 'MONOLITH'],
    phaseCss: ['#ecd59e', '#b59268', '#78e0b8'],
    phaseHex: [0xecd59e, 0xb59268, 0x78e0b8],
  },
  fire: {
    label: 'FIRE', robe: 0xa63222, trim: 0xffa64a, ribbonA: 0xff5a18, ribbonB: 0xfff2a8,
    phases: ['EMBER', 'FLAME', 'BLUE PLASMA'],
    phaseCss: ['#ffaa6e', '#ff6e24', '#86d8ff'],
    phaseHex: [0xffaa6e, 0xff6e24, 0x86d8ff],
  },
};

const CONCEPT = `
<ul>
  <li><b>One 3D Spatial Focus, Three Elements:</b> your cursor moves on the ground plane while the <b>scroll wheel sets height</b> (0–8.5 m). Switch between <b>1 Water</b>, <b>2 Earth</b>, and <b>3 Fire</b> on the fly — all elements persist and physically react together.</li>
  <li><b>RMB = PULL</b> matter toward your focus (draws water from the Lotus Fountain &amp; pools, rips earth from the ground anywhere, or ignites chi/brazier fire). <b>LMB = PUSH</b> along player→focus + footwork + cursor sweep.</li>
  <li><b>Q / E = Condense / Disperse:</b> Water (<b>Mist ↔ Liquid ↔ Ice</b>) · Earth (<b>Sand ↔ Rock ↔ Monolith</b>) · Fire (<b>Ember ↔ Flame ↔ Blue Plasma</b>).</li>
  <li><b>Cross-Element Physics &amp; Spirit Trial:</b> fire + water explodes into steam; fire superheats rock into glowing <b>Magma</b>; sweep your focus in circles to spin a <b>Vortex</b>. Strike the northern <b>Bronze Temple Gong</b> to start an escalating Spirit Trial!</li>
</ul>
<div class="techs">
  <div class="techs-title">Emergent Techniques — zero canned buttons</div>
  <div class="tn">Shield &amp; Whip</div><div class="th">pull near your chest for an orbiting barrier; whip the cursor fast to lash fluid ribbons</div>
  <div class="tn">Ice &amp; Monoliths</div><div class="th">release Water or Earth, press <b>Q</b> to freeze climbable crystal walls or stone pillars; push while held for spikes</div>
  <div class="tn">Magma Barrage</div><div class="th">rip Earth rocks, switch to Fire (<b>3</b>) and wash flames through them — they glow molten and burn targets</div>
  <div class="tn">Blue Plasma</div><div class="th">gather Fire, press <b>Q</b> to condense into hyper-velocity white-blue plasma lances</div>
  <div class="tn">Spout / Launch</div><div class="th">gather Water, Earth, or Fire under your feet and hold <b>Space / A</b> to ride a spout, pillar launch, or fire hover</div>
  <div class="tn">Cinematic View</div><div class="th">press <b>V</b> (or D-pad ↓) to glide between Tactical Iso and Cinematic 3/4 view</div>
</div>`;

const G = bootstrap({
  title: 'P2 · Spirit Oasis',
  tagline: 'Full 3D Spatial Bending — Water, Earth & Fire in an interactive sanctuary',
  concept: CONCEPT,
  pointerLock: false, crosshair: false, arenaRadius: 40, props: false,
  dummies: {
    hp: 160,
    positions: [V(0, 0, -11), V(-9, 0, -15), V(9, 0, -16), V(-17, 0, -5), V(17, 0, -5)],
  },
  kbm: [
    ['Mouse · Wheel', '3D bending focus & height'],
    ['RMB / LMB', 'PULL (gather) / PUSH (expel)'],
    ['Q / E', 'CONDENSE / DISPERSE phase'],
    ['1 / 2 / 3', 'Water / Earth / Fire'],
    ['WASD', 'footwork (adds to push)'],
    ['Space', 'jump · spout · launch · hover'],
    ['Ctrl / C', 'hold ROOT (×2 force, anchor)'],
    ['V', 'toggle Iso / Cinematic camera'],
  ],
  pad: [
    ['LS', 'move (adds to push)'],
    ['RS · R3', 'fly focus · snap in front'],
    ['RB / LB', 'raise / lower focus height'],
    ['LT / RT', 'analog PULL / PUSH'],
    ['X / Y', 'CONDENSE / DISPERSE phase'],
    ['D-pad ← ↑ →', 'Water / Earth / Fire'],
    ['A / B', 'lift-jump / hold ROOT'],
    ['D-pad ↓', 'toggle Iso / Cinematic camera'],
  ],
});
window.__G = G;
const { scene, world, input: I, fx, dust, rings, sfx, hud, dummies, engine } = G;

/* ------------------------------------------------------------------ arena & actors */
const arena = buildOasisArena(G);
upgradeDummiesVisuals(dummies);
dummies.list[2].mover = { origin: V(9, 0, -16), axis: V(1, 0, 0), amp: 5.5, speed: 0.85 };
dummies.list[4].mover = { origin: V(17, 0, -5), axis: V(0, 0, 1), amp: 5.5, speed: 0.72 };

const player = new Player(engine, world, { color: ELEM_META.water.robe, pos: V(0, 0.45, 9.5), speed: 7.4 });
const cam = new IsoCam(G.camera, { angle: 0.92, distance: 26, fov: 44 });
cam.focus.copy(player.feet);
const legs = player.group.children[1];

// Dress up the bender character: flowing mantle, wrist chi rings, and shoulder trim
const trimMat = new THREE.MeshStandardMaterial({ color: ELEM_META.water.trim, roughness: 0.35, metalness: 0.25, emissive: 0x0e3858, emissiveIntensity: 0.35 });
const collar = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.065, 8, 20), trimMat);
collar.rotation.x = Math.PI / 2; collar.position.y = 1.46;
const capeMat = new THREE.MeshStandardMaterial({ color: 0x184878, roughness: 0.72, side: THREE.DoubleSide });
const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.95, 2, 4), capeMat);
cape.position.set(0, 0.98, 0.34);
const wristGeo = new THREE.TorusGeometry(0.095, 0.025, 8, 18);
const wristMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff });
const wristL = new THREE.Mesh(wristGeo, wristMat); wristL.rotation.x = Math.PI / 2; wristL.position.y = -0.58;
const wristR = wristL.clone();
player.arms.L.pivot.add(wristL);
player.arms.R.pivot.add(wristR);
player.group.add(collar, cape);

/* ------------------------------------------------------------------ temps */
const _a = V(), _b = V(), _c = V(), _chest = V(), _D = V(), _pv = V(), _perp = V(), _wish = V(), _ev = V(), _ep = V();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V(), _col = new THREE.Color();
const UP = V(0, 1, 0);

// Color palettes
const COL_W_DEEP = new THREE.Color(0x1668bc), COL_W_HELD = new THREE.Color(0x3ec8ff), COL_W_FOAM = new THREE.Color(0xe8f9ff);
const COL_ICE = new THREE.Color(0xcff6ff), COL_ICE_FLY = new THREE.Color(0xf6feff), COL_ICE_MELT = new THREE.Color(0x7ac4ec);
const COL_ROCK = new THREE.Color(0x88765f), COL_ROCK_HELD = new THREE.Color(0xa68f70), COL_MAGMA = new THREE.Color(0xff5a18);
const COL_MONO = new THREE.Color(0x63766e), COL_MONO_RUNE = new THREE.Color(0x78e4bc);
const COL_SAND = new THREE.Color(0xdcb97a);
const COL_FLAME = new THREE.Color(0xff6b1c), COL_FLAME_HOT = new THREE.Color(0xffe068), COL_PLASMA = new THREE.Color(0x70d8ff), COL_PLASMA_CORE = new THREE.Color(0xeefaff);

/* ------------------------------------------------------------------ elemental particles */
const PHYS = {
  water: [
    { mass: 0.3, drag: 2.2, rest: 0.1, fric: 0.05, g: 0.03, coll: false },
    { mass: 1.0, drag: 0.32, rest: 0.05, fric: 0.04, g: 1.0, coll: true },
    { mass: 3.0, drag: 0.05, rest: 0.2, fric: 0.3, g: 1.0, coll: true },
  ],
  earth: [
    { mass: 0.45, drag: 1.8, rest: 0.08, fric: 0.12, g: 0.12, coll: false },
    { mass: 2.4, drag: 0.08, rest: 0.22, fric: 0.45, g: 1.05, coll: true },
    { mass: 4.5, drag: 0.03, rest: 0.12, fric: 0.65, g: 1.15, coll: true },
  ],
  fire: [
    { mass: 0.25, drag: 1.6, rest: 0.05, fric: 0.05, g: -0.06, coll: false },
    { mass: 0.55, drag: 0.5, rest: 0.1, fric: 0.05, g: -0.08, coll: false },
    { mass: 1.1, drag: 0.06, rest: 0.15, fric: 0.05, g: 0.0, coll: false },
  ],
};

const particles = [];
function setPhase(b, st) {
  const ud = b.userData;
  const p = PHYS[ud.el][st];
  ud.st = st; b.mass = p.mass; b.drag = p.drag; b.restitution = p.rest; b.friction = p.fric;
  b.gravityScale = p.g; b.collideBodies = p.coll; ud.idle = 0; ud.rest = 0; ud.stick = false;
}
function freezeBody(b) {
  const ud = b.userData;
  ud.frozen = true; ud.frozenT = 0; ud.ctrl = 0; ud.held = false; b.kinematic = true; b.vel.set(0, 0, 0);
}
function unfreezeBody(b) { b.userData.frozen = false; b.kinematic = false; }

function spawnElem(el, pos, vel, st = 1) {
  if (particles.length >= MAX_PARTICLES) {
    let victim = -1;
    for (let i = 0; i < particles.length; i++) {
      const u = particles[i].userData;
      if (!u.held && !u.frozen && (u.el === FIRE || u.st === 0)) { victim = i; break; }
    }
    if (victim < 0) {
      for (let i = 0; i < particles.length; i++) {
        if (!particles[i].userData.held && !particles[i].userData.frozen) { victim = i; break; }
      }
    }
    if (victim >= 0) { particles[victim].alive = false; particles.splice(victim, 1); }
    else return null;
  }
  let ox, oy, oz;
  do { ox = Math.random() * 2 - 1; oy = Math.random() * 2 - 1; oz = Math.random() * 2 - 1; } while (ox * ox + oy * oy + oz * oz > 1);
  const b = new Body({
    pos, vel, radius: PR, mass: 1,
    life: el === FIRE ? (5.5 + Math.random() * 2.5) : Infinity,
    userData: {
      el, st, frozen: false, ctrl: 0, held: false, thrown: 0, idle: 0, frozenT: 0, rest: 0, stick: false,
      seed: Math.random(), ox, oy, oz, hitCd: 0, lift: false, magma: 0,
      rq: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)),
    },
  });
  setPhase(b, st);
  world.add(b);
  particles.push(b);
  return b;
}

// Start with shimmering loose water near the lotus fountain so player can immediately bend
for (let i = 0; i < 24; i++) {
  const a = Math.random() * Math.PI * 2;
  spawnElem(WATER, V(Math.cos(a) * 1.4 + 2.4, 0.35 + Math.random() * 0.5, 4.8 + Math.sin(a) * 1.4), V(), 1);
}

/* ------------------------------------------------------------------ instanced visuals */
const liqMat = createLiquidMaterial(arena.env.sunDir);
const liqMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), liqMat, MAX_PARTICLES + 4);

const iceMat = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, roughness: 0.08, metalness: 0.1, clearcoat: 1, flatShading: true,
  emissive: 0x2a84ac, emissiveIntensity: 0.45, transparent: true, opacity: 0.94, envMapIntensity: 1.5,
});
const iceMesh = new THREE.InstancedMesh(makeIceCrystalGeometry(), iceMat, MAX_PARTICLES + 4);

const mistMat = new THREE.MeshBasicMaterial({ color: 0xf0f8ff, transparent: true, opacity: 0.15, depthWrite: false });
const mistMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), mistMat, MAX_PARTICLES + 4);

const rockMat = new THREE.MeshStandardMaterial({
  color: 0xffffff, roughness: 0.78, metalness: 0.08, flatShading: true, envMapIntensity: 0.8,
});
const rockMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockMat, MAX_PARTICLES + 4);

const monoMat = new THREE.MeshStandardMaterial({
  color: 0xffffff, roughness: 0.55, metalness: 0.16, flatShading: true, emissive: 0x16382c, emissiveIntensity: 0.35,
});
const monoMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.82, 1.0, 2.2, 6), monoMat, MAX_PARTICLES + 4);

const sandMat = new THREE.MeshBasicMaterial({ color: 0xe6c486, transparent: true, opacity: 0.24, depthWrite: false });
const sandMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), sandMat, MAX_PARTICLES + 4);

const fireMat = createFireMaterial();
const fireMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), fireMat, MAX_PARTICLES + 4);

for (const im of [liqMesh, iceMesh, mistMesh, rockMesh, monoMesh, sandMesh, fireMesh]) {
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.frustumCulled = false;
  im.count = 0;
  scene.add(im);
}
for (let i = 0; i < MAX_PARTICLES + 4; i++) {
  liqMesh.setColorAt(i, COL_W_DEEP);
  iceMesh.setColorAt(i, COL_ICE);
  rockMesh.setColorAt(i, COL_ROCK);
  monoMesh.setColorAt(i, COL_MONO);
  fireMesh.setColorAt(i, COL_FLAME);
}
liqMesh.castShadow = true; iceMesh.castShadow = true; iceMesh.receiveShadow = true;
rockMesh.castShadow = true; rockMesh.receiveShadow = true;
monoMesh.castShadow = true; monoMesh.receiveShadow = true;
mistMesh.renderOrder = 8; sandMesh.renderOrder = 8; fireMesh.renderOrder = 10;

// Dynamic curved chi tethers (left + right hand -> focus) + sweeping elemental whip ribbon
const tetherL = new FlowRibbon(scene, 18, { colorA: 0x3ac0ff, colorB: 0xe8fbff, width: 0.14, additive: true });
const tetherR = new FlowRibbon(scene, 18, { colorA: 0x3ac0ff, colorB: 0xe8fbff, width: 0.14, additive: true });
const whipRibbon = new FlowRibbon(scene, 24, { colorA: 0x26a6f0, colorB: 0xe8fbff, width: 0.58, additive: false });

/* ------------------------------------------------------------------ astrolabe focus reticle */
const addMat = (color, opacity = 1, depthTest = true) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest, blending: THREE.AdditiveBlending });
const reticle = new THREE.Group(); scene.add(reticle);
const retCoreMat = addMat(0x9fe6ff, 1, false);
const retCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 1), retCoreMat); retCore.renderOrder = 30;
const retGlowMat = addMat(0x4fc8ff, 0.28, false);
const retGlow = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), retGlowMat); retGlow.renderOrder = 29;
const retPivot = new THREE.Group();
const retRingMat = addMat(0x9fe6ff, 0.92, false);
const retRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 48, 1, 0, Math.PI * 1.55), retRingMat); retRing.renderOrder = 30;
const retRing2 = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.57, 48, 1, 0, Math.PI * 0.72), retRingMat); retRing2.renderOrder = 30;
const retRing3 = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.57, 48, 1, Math.PI, Math.PI * 0.72), retRingMat); retRing3.renderOrder = 30;
retPivot.add(retRing, retRing2, retRing3);
reticle.add(retCore, retGlow, retPivot);

// Luminous height beam + concentric ground footprint
const stemGeo = new THREE.CylinderGeometry(0.022, 0.036, 1, 8); stemGeo.translate(0, 0.5, 0);
const stemMat = new THREE.MeshBasicMaterial({ color: 0xcff2ff, transparent: true, opacity: 0.58, depthWrite: false, blending: THREE.AdditiveBlending });
const stem = new THREE.Mesh(stemGeo, stemMat); scene.add(stem);
const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.36, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.36, depthWrite: false }));
shadowDisc.rotation.x = -Math.PI / 2; scene.add(shadowDisc);
const shadowRingMat = new THREE.MeshBasicMaterial({ color: 0xbfeeff, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide });
const shadowRing = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.52, 36), shadowRingMat); shadowRing.rotation.x = -Math.PI / 2; scene.add(shadowRing);

const infRingMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const infRing = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 72), infRingMat); infRing.rotation.x = -Math.PI / 2; infRing.renderOrder = 12; scene.add(infRing);
const infGroundMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
const infGround = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 72), infGroundMat); infGround.rotation.x = -Math.PI / 2; scene.add(infGround);

const strainGeo = new THREE.BufferGeometry(); strainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
const strainLine = new THREE.Line(strainGeo, new THREE.LineBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.78, depthWrite: false }));
strainLine.frustumCulled = false; scene.add(strainLine);

const rootRingMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const rootRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.15, 48), rootRingMat); rootRing.rotation.x = -Math.PI / 2; scene.add(rootRing);

// Dynamic bending light that follows held fire/plasma or glows softly on water/earth
const bendLight = new THREE.PointLight(0x56c4ff, 0, 14, 1.6);
scene.add(bendLight);

/* ------------------------------------------------------------------ fx helpers & enemies */
function splash(p, n, speed, color = 0xcfeeff, size = 0.36) {
  for (let k = 0; k < n; k++) {
    _ev.set((Math.random() - 0.5) * speed, Math.random() * speed * 0.9 + 1, (Math.random() - 0.5) * speed);
    dust.emit({ pos: p, vel: _ev, color, size: size * (0.6 + Math.random() * 0.8), life: 0.5 + Math.random() * 0.4, drag: 1.2, gravity: -14, alpha: 0.85 });
  }
}
function steam(p, n, size = 1.8) {
  for (let k = 0; k < n; k++) {
    _ev.set((Math.random() - 0.5) * 2.2, 1.6 + Math.random() * 2.2, (Math.random() - 0.5) * 2.2);
    dust.emit({ pos: p, vel: _ev, color: 0xf2f6fa, size: size * (0.6 + Math.random() * 0.8), life: 0.95 + Math.random() * 0.6, drag: 1.5, gravity: 0.6, alpha: 0.42, grow: 2.1 });
  }
}
function sparkle(p, n, color = 0xcff6ff) {
  for (let k = 0; k < n; k++) {
    _ev.set((Math.random() - 0.5) * 3.5, Math.random() * 3.2, (Math.random() - 0.5) * 3.5);
    fx.emit({ pos: p, vel: _ev, color, size: 0.28 + Math.random() * 0.24, life: 0.42 + Math.random() * 0.3, drag: 2, gravity: -2 });
  }
}

const enemySys = createEnemySystem(G, { cam, player, sfxHelpers: { steam, sparkle } });
world.onRemove((b) => { if (b.mesh) scene.remove(b.mesh); });

/* ------------------------------------------------------------------ HUD */
const mMass = hud.meter('Held', '#48b8ff');
const mPull = hud.meter('Pull', '#5fd8ff');
const mPush = hud.meter('Push', '#ffb84a');
const mState = hud.meter('Phase', '#48b8ff');
const mHp = hud.meter('HP', '#ff6a5a');

const hudRoot = document.getElementById('hud');
const topBar = document.createElement('div');
topBar.className = 'top-bar';
topBar.innerHTML = `
  <div class="elem-pills">
    <span class="e-water on" data-el="water">1 · WATER</span>
    <span class="e-earth" data-el="earth">2 · EARTH</span>
    <span class="e-fire" data-el="fire">3 · FIRE</span>
  </div>
  <div class="phase-pills">
    <span class="p-0">MIST</span><span class="arrow">↔</span>
    <span class="p-1 on">LIQUID</span><span class="arrow">↔</span>
    <span class="p-2">ICE</span>
  </div>
  <div class="phase-hint"></div>`;
hudRoot.appendChild(topBar);
const elemPillEls = {
  water: topBar.querySelector('[data-el="water"]'),
  earth: topBar.querySelector('[data-el="earth"]'),
  fire: topBar.querySelector('[data-el="fire"]'),
};
const pillEls = [topBar.querySelector('.p-0'), topBar.querySelector('.p-1'), topBar.querySelector('.p-2')];
const phaseHint = topBar.querySelector('.phase-hint');
const trialBanner = document.createElement('div');
trialBanner.className = 'trial-banner';
hudRoot.appendChild(trialBanner);

function updatePhaseHint() {
  phaseHint.textContent = I.activeDevice === 'pad'
    ? 'X condense · Y disperse · D-pad ←↑→ element · D↓ camera'
    : 'Q condense · E disperse · 1/2/3 element · V camera';
}
updatePhaseHint();
I.onDeviceChange(updatePhaseHint);

const techCd = {};
function tech(name, color = '#9fe6ff') {
  const now = performance.now();
  if (techCd[name] && now - techCd[name] < 4500) return;
  techCd[name] = now; hud.toast(name, color);
}

// Protect Ctrl+WASD while rooted
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && hud.started && !hud.paused && /^(Key[A-Z]|Space|Digit\d)$/.test(e.code)) e.preventDefault();
}, { capture: true });

/* ------------------------------------------------------------------ audio */
const waterLoop = sfx.loop('water');
const fireLoop = sfx.loop('fire');
const humLoop = sfx.loop('hum');

/* ------------------------------------------------------------------ physics listeners */
let splashBudget = 0;
world.onStatic((b, speed) => {
  const ud = b.userData;
  if (ud.enemyProj) { enemySys.explodeProjectile(b); return; }
  if (!ud.el || ud.frozen) return;
  if (ud.el === WATER && ud.st === 2) {
    if (!ud.held) ud.stick = true;
    if (speed > 6 && splashBudget-- > 0) { sparkle(b.pos, 3); sfx.play('ice', { vol: Math.min(0.5, speed / 40), pitch: 0.9 + Math.random() * 0.3, minGap: 0.05 }); }
    return;
  }
  if (ud.el === EARTH && ud.st === 2) {
    if (!ud.held) ud.stick = true;
    if (speed > 6 && splashBudget-- > 0) { splash(b.pos, 3, 4, 0x9c8b74, 0.45); sfx.play('thud', { vol: Math.min(0.55, speed / 32), pitch: 0.7, minGap: 0.05 }); }
    return;
  }
  if (ud.el === WATER && ud.st === 1 && speed > 4.5 && splashBudget-- > 0) {
    splash(b.pos, 3 + Math.min(6, speed * 0.25) | 0, Math.min(7, speed * 0.4));
    sfx.play('splash', { vol: Math.min(0.55, speed / 35), pitch: 0.8 + Math.random() * 0.5, minGap: 0.045 });
  }
  if (ud.el === EARTH && ud.st === 1 && speed > 6 && splashBudget-- > 0) {
    splash(b.pos, 3, 4, 0x8f7e66, 0.38);
    sfx.play('thud', { vol: Math.min(0.45, speed / 35), pitch: 0.85, minGap: 0.06 });
  }
});
world.onContact((a, b) => {
  const ua = a.userData, ub = b.userData;
  if (ua.el && ub.el) {
    if (ua.st === 2 && (ua.el === WATER || ua.el === EARTH) && !ua.frozen && !ua.held && ub.frozen) ua.stick = true;
    if (ub.st === 2 && (ub.el === WATER || ub.el === EARTH) && !ub.frozen && !ub.held && ua.frozen) ub.stick = true;
  }
});

/* ------------------------------------------------------------------ state */
let activeElem = WATER;
let camPreset = 'iso'; // 'iso' | 'cinematic'
const focus = V(0, 1.3, 4), focusPrev = focus.clone(), focusVel = V(), rawFocus = V();
let height = 1.3, targetH = 1.3, strained = false, focusMode = 'mouse';
const padOff = V(0, 0, -4.5), padVel = V(); let padHoldT = 0;
let lastNdcX = 0, lastNdcY = 0;
let kPull = 0, kPush = 0, pullF = 0, pushF = 0, prevPush = 0, prevPull = 0;
let rooted = false, wasRooted = false, rootVis = 0, lifting = false, liftElem = WATER;
let hp = 100, hpRegenT = 0;
let underCount = 0, liftN = 0, heldN = 0, frozenN = 0, waterMoveSum = 0, fireMoveSum = 0, pushedN = 0;
let IR = 3.0, shieldF = 0, domState = 1, domFrac = 0;
let rumbleT = 0, lastNow = performance.now(), rdt = 1 / 60;
let stateCounts = [0, 0, 0];
let earthSpawnAcc = 0, fireSpawnAcc = 0;
let vortexCharge = 0, vortexDir = 1, prevFocusAng = 0;
const heldCentroid = V();
const cohList = [];

function setElement(el) {
  if (!ELEM_META[el] || activeElem === el) return;
  activeElem = el;
  const M = ELEM_META[el];
  player.robeMat.color.setHex(M.robe);
  trimMat.color.setHex(M.trim);
  wristMat.color.setHex(M.trim);
  capeMat.color.setHex(el === WATER ? 0x164470 : el === EARTH ? 0x385028 : 0x6e1a12);
  tetherL.setColors(M.ribbonA, M.ribbonB);
  tetherR.setColors(M.ribbonA, M.ribbonB);
  whipRibbon.setColors(M.ribbonA, M.ribbonB);
  for (const k of [WATER, EARTH, FIRE]) elemPillEls[k].classList.toggle('on', k === el);
  for (let i = 0; i < 3; i++) {
    pillEls[i].textContent = M.phases[i];
    pillEls[i].style.color = M.phaseCss[i];
  }
  rings.spawn(_a.copy(player.feet).setY(0.1), { color: M.trim, maxRadius: 2.5, life: 0.35 });
  sfx.play('pop', { vol: 0.45, pitch: el === WATER ? 1.1 : el === EARTH ? 0.75 : 1.35 });
  hud.toast(M.label, M.phaseCss[1]);
}
for (let i = 0; i < 3; i++) {
  pillEls[i].textContent = ELEM_META.water.phases[i];
  pillEls[i].style.color = ELEM_META.water.phaseCss[i];
}

function toggleCameraPreset() {
  camPreset = camPreset === 'iso' ? 'cinematic' : 'iso';
  hud.toast(camPreset === 'cinematic' ? 'CINEMATIC 3/4 VIEW' : 'TACTICAL ISO VIEW', '#c8ecff');
  sfx.play('pop', { vol: 0.35, pitch: 1.2 });
}

/* ------------------------------------------------------------------ main update */
G.update = (dt, t) => {
  const now = performance.now();
  rdt = Math.min(1 / 30, Math.max(1e-4, (now - lastNow) / 1000)); lastNow = now;
  splashBudget = 8;

  if (I.keyPressed('Digit1') || I.btnPressed(PAD.LEFT)) setElement(WATER);
  if (I.keyPressed('Digit2') || I.btnPressed(PAD.UP)) setElement(EARTH);
  if (I.keyPressed('Digit3') || I.btnPressed(PAD.RIGHT)) setElement(FIRE);
  if (I.keyPressed('KeyV') || I.btnPressed(PAD.DOWN)) toggleCameraPreset();
  if (I.keyPressed('KeyG')) { if (arena.gong.ring(1.2)) enemySys.trial.startOrNext(); }

  /* --- verbs: pressure --- */
  const P = I.pad;
  kPull = I.mouse.buttons[2] ? Math.min(1, kPull + rdt / 0.24) : 0;
  kPush = I.mouse.buttons[0] ? Math.min(1, kPush + rdt / 0.24) : 0;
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
  targetH -= I.mouse.wheel * 0.52;
  let hIn = 0;
  if (I.btn(PAD.RB)) hIn += 1;
  if (I.btn(PAD.LB)) hIn -= 1;
  targetH += hIn * 4.8 * rdt;
  if (I.btnPressed(PAD.RS)) {
    player.forward(padOff).multiplyScalar(3.5); padVel.set(0, 0, 0); targetH = 1.4;
    rings.spawn(_a.set(player.feet.x + padOff.x, 0.05, player.feet.z + padOff.z), { color: ELEM_META[activeElem].trim, maxRadius: 1.4, life: 0.3 });
  }
  targetH = clamp(targetH, H_MIN, H_MAX);
  height += (targetH - height) * Math.min(1, rdt * 14);

  if (focusMode === 'mouse') {
    cam.screenToPlane(I.mouse.ndcX, I.mouse.ndcY, height, rawFocus);
  } else {
    const mag = P.rmag;
    if (mag > 0) cam.moveDir({ x: P.rx / mag, y: -P.ry / mag }, _a); else _a.set(0, 0, 0);
    padHoldT = mag > 0.85 ? padHoldT + rdt : 0;
    const spd = 16 * Math.pow(mag, 1.65) * (1 + 0.9 * Math.min(1, padHoldT / 0.45));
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

  // Organic Vortex detection
  const angNow = Math.atan2(focus.z - _chest.z, focus.x - _chest.x);
  let dAng = Math.atan2(Math.sin(angNow - prevFocusAng), Math.cos(angNow - prevFocusAng));
  prevFocusAng = angNow;
  if (pulling && focusSpeed > 5.5 && Math.abs(dAng) > 0.015) {
    vortexDir = Math.sign(dAng) || vortexDir;
    vortexCharge = Math.min(1, vortexCharge + Math.abs(dAng) * 0.9);
  } else {
    vortexCharge = Math.max(0, vortexCharge - rdt * 0.85);
  }

  /* --- player --- */
  const mv = I.moveVector();
  cam.moveDir(mv, _wish);
  if (rooted) _wish.set(0, 0, 0);
  _a.subVectors(focus, player.feet); player.faceDir(_a);
  player.update(dt, _wish, { faceMove: false, speedMul: lifting ? 0.72 : 1 });
  player.setArmTarget('L', focus); player.setArmTarget('R', focus);

  if (rooted && !wasRooted) {
    sfx.play('thud', { vol: 0.55, pitch: 0.75 });
    rings.spawn(_a.copy(player.feet).setY(player.feet.y + 0.06), { color: 0xffd27a, maxRadius: 2.5, life: 0.38 });
    for (let k = 0; k < 12; k++) { _ev.set((Math.random() - 0.5) * 5, Math.random() * 1.6, (Math.random() - 0.5) * 5); dust.emit({ pos: player.feet, vel: _ev, color: 0x9a8a70, size: 0.65, life: 0.6, drag: 3, gravity: -4, alpha: 0.65 }); }
    I.rumble(0.5, 0.25, 90);
  }
  wasRooted = rooted;

  // Jump / Elemental Lift
  const jumpPressed = I.keyPressed('Space') || I.btnPressed(PAD.A);
  const jumpHeld = I.key('Space') || I.btn(PAD.A);
  if (jumpPressed && !rooted) {
    if (underCount >= 6) {
      if (liftElem === EARTH) {
        player.body.vel.y = 14.5;
        player.body.grounded = false;
        tech('EARTH PILLAR LAUNCH', '#e2b872');
        sfx.play('thud', { vol: 0.8, pitch: 0.6 }); sfx.play('crack', { vol: 0.6, pitch: 0.9 });
        rings.spawn(_a.copy(player.feet).setY(0.08), { color: 0xe2b872, maxRadius: 3.6, life: 0.45 });
        cam.shake(0.25); I.rumble(0.7, 0.4, 140);
      } else {
        lifting = true;
        tech(liftElem === FIRE ? 'FIRE JET HOVER' : 'WATER SPOUT', liftElem === FIRE ? '#ff9a48' : '#7fd8ff');
        sfx.play(liftElem === FIRE ? 'fire' : 'splash', { vol: 0.7, pitch: 0.7 });
        rings.spawn(_a.copy(player.feet).setY(0.08), { color: liftElem === FIRE ? 0xff8a30 : 0x7fd8ff, maxRadius: 3.2, life: 0.5 });
      }
    } else if (player.jump(9.6)) {
      sfx.play('whoosh', { vol: 0.25, pitch: 1.4 });
    }
  }
  if (lifting && (!jumpHeld || (liftN < 4 && underCount < 4))) lifting = false;
  if (lifting) {
    const n = Math.max(liftN, underCount);
    const Hmax = Math.min(9.2, 1.4 + n * 0.14);
    const tv = clamp((Hmax - player.feet.y) * 3.8, -3, 11.5);
    player.body.vel.y += (tv - player.body.vel.y) * Math.min(1, dt * 8) + 22 * dt;
    if (Math.random() < 0.8) {
      if (liftElem === FIRE) fx.emit({ pos: _a.copy(player.feet).setY(Math.max(0.15, player.feet.y - 0.1)), vel: V((Math.random() - 0.5) * 2.5, -5, (Math.random() - 0.5) * 2.5), color: 0xff8c2a, size: 0.8, life: 0.35, drag: 1.2 });
      else splash(_a.copy(player.feet).setY(Math.max(0.1, player.feet.y - 0.2)), 2, 4, 0xdff4ff, 0.45);
    }
  }

  /* --- draw new matter out of sources based on activeElem --- */
  IR = (2.6 + 1.7 * pullF) * (rooted ? 1.22 : 1);
  let drew = 0;

  if (activeElem === WATER) {
    for (const s of arena.sources) {
      s.amount = Math.min(s.cap, s.amount + s.regen * dt);
      if (!pulling || s.amount < 1) { s.acc = 0; continue; }
      const dxz = Math.hypot(focus.x - s.pos.x, focus.z - s.pos.z);
      if (dxz > s.r + IR * 0.95 || focus.y - s.top > IR + 3.0) { s.acc = 0; continue; }
      s.acc += dt * 42 * pullF * rootMul;
      while (s.acc >= 1 && s.amount >= 1) {
        s.acc -= 1; s.amount -= 1; drew++;
        const ang = Math.atan2(focus.z - s.pos.z, focus.x - s.pos.x) + (Math.random() - 0.5) * 2.2;
        const rad = Math.sqrt(Math.random()) * s.r * 0.82;
        _a.set(s.pos.x + Math.cos(ang) * rad, s.top + 0.16, s.pos.z + Math.sin(ang) * rad);
        _b.subVectors(focus, _a).normalize().multiplyScalar(5.5); _b.y += 3.2;
        const nb = spawnElem(WATER, _a, _b, 1);
        if (nb) {
          nb.userData.ctrl = 1.6;
          if (Math.random() < 0.35) { splash(_a, 2, 3); arena.addRipple(_a, t); }
        }
      }
    }
    if (drew > 0) {
      sfx.play('splash', { vol: 0.25, pitch: 1.3 + Math.random() * 0.3, minGap: 0.08 });
      if (pushing) tech('WATER CANNON', '#5fd8ff');
    }
  } else if (activeElem === EARTH) {
    if (pulling && focus.y < 4.8) {
      const groundH = engine.surfaceHeight(focus.x, focus.z, focus.y);
      earthSpawnAcc += dt * 22 * pullF * rootMul;
      while (earthSpawnAcc >= 1) {
        earthSpawnAcc -= 1; drew++;
        _a.set(focus.x + (Math.random() - 0.5) * 2.4, groundH + 0.25, focus.z + (Math.random() - 0.5) * 2.4);
        _b.subVectors(focus, _a).normalize().multiplyScalar(5); _b.y += 4.2;
        const nb = spawnElem(EARTH, _a, _b, 1);
        if (nb) {
          nb.userData.ctrl = 1.6;
          if (Math.random() < 0.45) dust.emit({ pos: _a, vel: V((Math.random() - 0.5) * 3, 2.2, (Math.random() - 0.5) * 3), color: 0x9c8c74, size: 0.7, life: 0.55, drag: 2, alpha: 0.65 });
        }
      }
      if (drew > 0) {
        sfx.play('crack', { vol: 0.32, pitch: 0.75 + Math.random() * 0.2, minGap: 0.1 });
        if (Math.random() < 0.25) rings.spawn(V(focus.x, groundH + 0.05, focus.z), { color: 0xc9a268, maxRadius: 2.2, life: 0.3 });
      }
    } else earthSpawnAcc = 0;
  } else if (activeElem === FIRE) {
    let nearBrazier = null;
    for (const br of arena.braziers) {
      if (br.pos.distanceTo(focus) < IR + 2.2) { nearBrazier = br; break; }
    }
    if (pulling || pushing) {
      const rate = (nearBrazier ? 42 : 24) * Math.max(pullF, pushing ? pushF * 0.75 : 0) * rootMul;
      fireSpawnAcc += dt * rate;
      while (fireSpawnAcc >= 1) {
        fireSpawnAcc -= 1; drew++;
        if (nearBrazier && pulling) {
          _a.copy(nearBrazier.pos).add(V((Math.random() - 0.5) * 0.7, 0.2, (Math.random() - 0.5) * 0.7));
          _b.subVectors(focus, _a).normalize().multiplyScalar(7);
        } else {
          player.hand(Math.random() < 0.5 ? 'L' : 'R', _a);
          _b.subVectors(focus, _a).normalize().multiplyScalar(8);
        }
        const nb = spawnElem(FIRE, _a, _b, 1);
        if (nb) nb.userData.ctrl = 1.5;
      }
      if (drew > 0 && nearBrazier) tech('BRAZIER SURGE', '#ffb050');
    } else fireSpawnAcc = 0;
  }

  /* --- push direction & context --- */
  _D.subVectors(focus, _chest);
  const dLen = _D.length();
  if (dLen < 1.2) player.forward(_D); else _D.multiplyScalar(1 / dLen);
  _perp.crossVectors(_D, UP); if (_perp.lengthSq() < 1e-4) _perp.set(1, 0, 0); _perp.normalize();
  _pv.copy(player.body.vel).multiplyScalar(1.15);
  const pushSpeed = (9 + 25 * pushF) * rootMul;
  const pushK = 1 - Math.exp(-12 * dt);
  shieldF = clamp((2.9 - focus.distanceTo(_chest)) / 1.2, 0, 1);
  const r2 = IR * IR, rWide2 = (IR * 1.6) * (IR * 1.6);
  const pf = player.feet;

  /* --- per-body simulation --- */
  heldN = 0; frozenN = 0; underCount = 0; liftN = 0; waterMoveSum = 0; fireMoveSum = 0; pushedN = 0;
  stateCounts[0] = stateCounts[1] = stateCounts[2] = 0;
  heldCentroid.set(0, 0, 0);
  let pushedIce = 0, pushedDisperse = 0, pushedPlasma = 0, unfroze = 0, w = 0;
  const blobR = 0.34 * Math.cbrt(Math.max(1, particles.length * 0.38));

  for (let i = 0; i < particles.length; i++) {
    const b = particles[i];
    if (!b.alive) continue;
    particles[w++] = b;
    const ud = b.userData, p = b.pos, v = b.vel, st = ud.st, el = ud.el;
    ud.hitCd -= dt; ud.thrown -= dt;
    if (ud.magma > 0) ud.magma = Math.max(0, ud.magma - dt * 0.25);

    const dx = p.x - focus.x, dy = p.y - focus.y, dz = p.z - focus.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const inR = d2 < r2;
    const controllable = (el === activeElem);

    if (pulling && controllable) {
      if (inR) {
        if (ud.frozen) { if (pullF > 0.3) { unfreezeBody(b); unfroze++; ud.ctrl = 1.6; } }
        else ud.ctrl = 1.6;
      }
      if (ud.ctrl > 0 && d2 > 180) ud.ctrl = 0;
    } else {
      ud.ctrl -= dt;
    }
    ud.held = pulling && controllable && ud.ctrl > 0 && !ud.frozen;

    ud.lift = false;
    if (lifting && !ud.frozen && (el === WATER || el === FIRE) && st !== 0) {
      const sx = p.x - pf.x, sz = p.z - pf.z;
      if (sx * sx + sz * sz < 10 && p.y < pf.y + 1.6) { ud.lift = true; liftN++; }
    }

    if (ud.frozen) {
      frozenN++;
      ud.frozenT += dt;
      if (el === WATER && ud.frozenT > 36) { unfreezeBody(b); setPhase(b, 1); }
      else if (el === EARTH && ud.frozenT > 42) { unfreezeBody(b); setPhase(b, 1); }
      if (controllable && (inR || ud.ctrl > 0)) stateCounts[st]++;
      continue;
    }

    const sp = PHYS[el][st];
    if (ud.lift) {
      const ang = t * 5.8 + ud.seed * 6.283;
      const tx = pf.x + Math.cos(ang) * 0.5, tz = pf.z + Math.sin(ang) * 0.5;
      const ty = Math.max(0.2, pf.y * (0.1 + 0.85 * ud.seed) - 0.15);
      v.x += ((tx - p.x) * 52 - (v.x - player.body.vel.x) * 9) * dt;
      v.y += ((ty - p.y) * 52 - (v.y - player.body.vel.y) * 9) * dt;
      v.z += ((tz - p.z) * 52 - (v.z - player.body.vel.z) * 9) * dt;
      b.gravityScale = 0;
    } else if (ud.held) {
      heldN++;
      heldCentroid.add(p);
      let tx = focus.x + ud.ox * blobR, ty = focus.y + ud.oy * blobR * 0.85, tz = focus.z + ud.oz * blobR;
      if (shieldF > 0) {
        const ang = t * 2.8 + ud.seed * 6.283;
        const rr = 1.55 + 0.3 * ud.ox;
        tx += (_chest.x + Math.cos(ang) * rr - tx) * shieldF;
        ty += (_chest.y - 0.2 + ud.oy * 0.9 - ty) * shieldF;
        tz += (_chest.z + Math.sin(ang) * rr - tz) * shieldF;
      } else if (vortexCharge > 0.25) {
        const hFrac = ud.seed;
        const ang = t * (7.5 + vortexCharge * 6) * vortexDir + ud.seed * 18;
        const rad = 0.65 + hFrac * (1.8 + vortexCharge * 1.2);
        tx = focus.x + Math.cos(ang) * rad;
        ty = focus.y - 0.8 + hFrac * 3.2;
        tz = focus.z + Math.sin(ang) * rad;
      }
      const stiff = st === 0 ? 11 : st === 2 ? 42 : (el === EARTH ? 24 : 32);
      const k = stiff * (0.35 + 0.65 * pullF) * rootMul * (1 + shieldF * 0.6);
      const c = 2 * Math.sqrt(k) * (st === 2 ? 0.88 : st === 0 ? 0.95 : 0.56);
      const fvx = focusVel.x * 0.82, fvy = focusVel.y * 0.82, fvz = focusVel.z * 0.82;
      let ax = (tx - p.x) * k - (v.x - fvx) * c;
      let ay = (ty - p.y) * k - (v.y - fvy) * c;
      let az = (tz - p.z) * k - (v.z - fvz) * c;
      const am = Math.sqrt(ax * ax + ay * ay + az * az), cap = 170 * rootMul;
      if (am > cap) { const sc = cap / am; ax *= sc; ay *= sc; az *= sc; }
      v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
      b.gravityScale = sp.g * (1 - Math.min(1, pullF * 1.5));
    } else {
      b.gravityScale = sp.g;
    }

    if (pushing && controllable && d2 < 420 && (ud.ctrl > 0 || d2 < (st === 0 ? rWide2 : r2))) {
      let doPush = true;
      if (ud.held) {
        const proj = dx * _D.x + dy * _D.y + dz * _D.z;
        if (proj < 0.32 && shieldF < 0.5) doPush = false; else { ud.held = false; heldN--; }
      }
      if (doPush) {
        const mul = st === 0 ? 0.6 : (el === FIRE && st === 2) ? 1.65 : st === 2 ? 1.25 : 1.0;
        const s = pushSpeed * mul;
        let tvx = _D.x * s + _pv.x + focusVel.x * 0.6;
        let tvy = _D.y * s + _pv.y * 0.5 + focusVel.y * 0.6;
        let tvz = _D.z * s + _pv.z + focusVel.z * 0.6;
        if (st === 0) {
          const sp2 = (ud.seed - 0.5) * s * 1.15;
          tvx += _perp.x * sp2; tvz += _perp.z * sp2; tvy += ud.oy * s * 0.3;
          pushedDisperse++;
        }
        if (el === WATER && st === 2) pushedIce++;
        if (el === FIRE && st === 2) pushedPlasma++;
        v.x += (tvx - v.x) * pushK; v.y += (tvy - v.y) * pushK; v.z += (tvz - v.z) * pushK;
        if (pulling) ud.ctrl = 0; else if (ud.thrown <= 0) ud.ctrl = Math.max(ud.ctrl, 1.0);
        ud.thrown = 1.45;
        pushedN++;
        b.gravityScale = sp.g;
      }
    }

    const spd2 = v.x * v.x + v.y * v.y + v.z * v.z;
    const spd = Math.sqrt(spd2);
    if (el === FIRE) fireMoveSum += spd; else waterMoveSum += spd;

    if (b.grounded && !ud.held && st !== 0) {
      const f = Math.max(0, 1 - (ud.thrown > 0 ? 0.45 : 4.5) * dt);
      v.x *= f; v.z *= f;
    }

    if (st === 2 && (el === WATER || el === EARTH)) {
      if (!ud.held && !ud.lift) {
        ud.rest = spd < 0.85 ? ud.rest + dt : 0;
        if ((ud.stick && ud.thrown < 1.2) || ud.rest > 0.38 || (b.grounded && spd < 3.2 && ud.thrown < 1.2)) freezeBody(b);
      } else ud.stick = false;
    }

    if (st === 0 && (el === WATER || el === EARTH)) {
      if (!ud.held) { ud.idle += dt; if (ud.idle > 10 + ud.seed * 3) setPhase(b, 1); } else ud.idle = 0;
    }

    if (el === WATER && st === 1 && !ud.held && ud.ctrl <= 0 && p.y < 0.7 && spd < 8) {
      for (const s of arena.sources) {
        if (s.kind !== 'pool') continue;
        const ax = p.x - s.pos.x, az = p.z - s.pos.z;
        if (ax * ax + az * az < s.r * s.r * 0.82) {
          b.alive = false; s.amount = Math.min(s.cap, s.amount + 1);
          arena.addRipple(p, t);
          w--; break;
        }
      }
      if (!b.alive) continue;
    }

    if (st !== 0) {
      const ux = p.x - pf.x, uz = p.z - pf.z;
      if (ux * ux + uz * uz < 4.5 && p.y < pf.y + 1.3 && p.y > pf.y - 9) { underCount++; liftElem = el; }
    }
    if (controllable && (inR || ud.ctrl > 0)) stateCounts[st]++;

    // Temple Gong strike
    if (spd > 6.5 && p.distanceToSquared(arena.gong.pos) < (arena.gong.radius + 0.5) ** 2) {
      if (arena.gong.ring(spd / 14)) {
        enemySys.trial.startOrNext();
        cam.shake(0.28);
        I.rumble(0.7, 0.5, 180);
      }
    }
  }
  particles.length = w;
  if (unfroze > 0) { sfx.play('crack', { vol: 0.5, pitch: 1.3 }); sparkle(focus, 8); }

  if (vortexCharge > 0.72 && heldN >= 10) {
    tech(activeElem === WATER ? 'WHIRLPOOL' : activeElem === EARTH ? 'SAND DEVIL' : 'FIRE TORNADO', ELEM_META[activeElem].phaseCss[1]);
  }

  /* --- cohesion (liquid water) + cross-element reactions --- */
  cohList.length = 0;
  for (const b of particles) if (!b.userData.frozen && b.userData.el === WATER && b.userData.st === 1) cohList.push(b);
  const COH = 7.5 * dt;
  for (let i = 0; i < cohList.length; i++) {
    const a = cohList[i], pa = a.pos;
    for (let j = i + 1; j < cohList.length; j++) {
      const c = cohList[j], pc = c.pos;
      const dx = pc.x - pa.x; if (dx > 1 || dx < -1) continue;
      const dz = pc.z - pa.z; if (dz > 1 || dz < -1) continue;
      const dy = pc.y - pa.y;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 1 || d2 < 0.28) continue;
      const d = Math.sqrt(d2);
      const f = COH * (1 - (d - 0.52) / 0.48) / d;
      a.vel.x += dx * f; a.vel.y += dy * f; a.vel.z += dz * f;
      c.vel.x -= dx * f; c.vel.y -= dy * f; c.vel.z -= dz * f;
    }
  }

  let reactBudget = 6;
  for (let i = 0; i < particles.length && reactBudget > 0; i++) {
    const f = particles[i];
    if (!f.alive || f.userData.el !== FIRE) continue;
    const fp = f.pos;
    for (let j = 0; j < particles.length && reactBudget > 0; j++) {
      const o = particles[j];
      if (!o.alive || o.userData.el === FIRE) continue;
      const dx = o.pos.x - fp.x, dy = o.pos.y - fp.y, dz = o.pos.z - fp.z;
      if (dx * dx + dy * dy + dz * dz > 0.9) continue;
      const uo = o.userData;
      if (uo.el === WATER) {
        reactBudget--;
        if (uo.st === 2) {
          if (uo.frozen) unfreezeBody(o);
          setPhase(o, 1);
          steam(o.pos, 4, 1.8);
          tech('MELT!', '#bff0ff');
        } else if (uo.st === 1) {
          setPhase(o, 0);
          o.vel.y += 2.5;
          steam(o.pos, 6, 2.2);
          tech('STEAM EXPLOSION!', '#eef6ff');
        }
        f.alive = false;
        sfx.play('splash', { vol: 0.3, pitch: 1.6, minGap: 0.08 });
        break;
      } else if (uo.el === EARTH && uo.st >= 1 && uo.magma < 0.7) {
        reactBudget--;
        uo.magma = 1.0;
        sparkle(o.pos, 3, 0xff7a22);
        tech('MAGMA ROCK!', '#ff7a2a');
      }
    }
  }

  /* --- condense / disperse --- */
  const cond = I.keyPressed('KeyQ') || I.btnPressed(PAD.X);
  const disp = I.keyPressed('KeyE') || I.btnPressed(PAD.Y);
  if (cond || disp) changeState(cond ? 1 : -1, pulling);

  /* --- feedback --- */
  if (pushStart) {
    sfx.play(activeElem === FIRE ? 'fire' : 'whoosh', { vol: 0.35 + 0.3 * Math.min(1, pushedN / 40), pitch: 0.85 + Math.random() * 0.2 });
    rings.spawn(focus, { color: ELEM_META[activeElem].trim, maxRadius: 1.8 + pushF * 2.2, life: 0.32, normal: _D, opacity: 0.65 });
    if (pushedN > 4) cam.shake(0.06 + Math.min(0.22, pushedN / 280));
  }
  if (pullStart) rings.spawn(focus, { color: ELEM_META[activeElem].trim, maxRadius: IR, life: 0.28, opacity: 0.4 });
  if (pushing && pushedIce >= 4) tech('ICE SPIKES', '#bff0ff');
  if (pushing && pushedPlasma >= 4) tech('BLUE PLASMA LANCE', '#86d8ff');
  if (pushing && pushedDisperse >= 8) tech(activeElem === WATER ? 'MIST SCREEN' : activeElem === EARTH ? 'SANDSTORM' : 'EMBER CURTAIN', ELEM_META[activeElem].phaseCss[0]);
  if (pulling && shieldF > 0.6 && heldN >= 8) tech(`${ELEM_META[activeElem].label} SHIELD`, ELEM_META[activeElem].phaseCss[1]);
  if (pulling && heldN >= 8 && focusSpeed > 16 && shieldF < 0.3) tech(`${ELEM_META[activeElem].label} WHIP`, ELEM_META[activeElem].phaseCss[1]);

  rumbleT -= rdt;
  if (rumbleT <= 0 && I.activeDevice === 'pad' && (pulling || pushing)) {
    rumbleT = 0.1;
    const amt = Math.min(1, (heldN + pushedN) / 85);
    I.rumble(amt * pushF * 0.82 + 0.05, amt * pullF * 0.6 + 0.04, 130);
  }

  enemySys.updateEnemies(dt, t, {
    particles,
    isBlinding: (b) => b.userData.st === 0 && (b.userData.el === WATER || b.userData.el === EARTH),
    onPlayerDamage: (dmg, vel) => {
      hp -= dmg; hpRegenT = 3;
      player.hitFlash = 0.25;
      if (!rooted) { _a.copy(vel).setY(0).normalize().multiplyScalar(7.5); _a.y = 3.4; player.knock(_a); }
      else floatText(_a.copy(_chest).setY(_chest.y + 0.8), 'ROOTED', { color: '#ffd27a', size: 14 });
      floatText(_chest, `-${dmg}`, { color: '#ff7a5a', size: 18 });
      cam.shake(0.35); G.hitStop = 0.04; I.rumble(0.8, 0.5, 200);
      sfx.play('thud', { vol: 0.6 });
      if (hp <= 0) { hp = 100; hud.toast('RECOVERED — shield or blind with mist/sand!', '#ff9a6a'); }
    },
  });

  processElementHits(dt);
  arena.updateArena(dt, t);

  hpRegenT -= dt;
  if (hpRegenT <= 0) hp = Math.min(100, hp + 6.5 * dt);
};

/* ------------------------------------------------------------------ condense / disperse */
function changeState(dir, pulling) {
  let n = 0, froze = 0, toDisp = 0, toMid = 0, toCond = 0;
  const r2 = (IR + 0.8) * (IR + 0.8);
  for (const b of particles) {
    const ud = b.userData;
    if (ud.el !== activeElem) continue;
    if (!(ud.ctrl > 0 || b.pos.distanceToSquared(focus) < r2)) continue;
    if (ud.frozen) {
      if (dir < 0) { unfreezeBody(b); setPhase(b, 1); n++; toMid++; }
      continue;
    }
    const ns = clamp(ud.st + dir, 0, 2);
    if (ns === ud.st) continue;
    setPhase(b, ns); n++;
    if (ns === 2) {
      toCond++;
      if ((activeElem === WATER || activeElem === EARTH) && !(pulling && ud.ctrl > 0)) {
        freezeBody(b); froze++;
        if (froze < 28 && Math.random() < 0.5) sparkle(b.pos, 2, ELEM_META[activeElem].phaseHex[2]);
      }
    } else if (ns === 0) {
      toDisp++;
      if (activeElem === WATER && Math.random() < 0.5) steam(b.pos, 1, 1.3);
      b.vel.y += 1.5;
    } else toMid++;
  }
  if (n === 0) {
    sfx.play('pop', { vol: 0.4, pitch: 0.6 });
    rings.spawn(focus, { color: 0x888888, maxRadius: IR, life: 0.25, opacity: 0.3 });
    return;
  }
  const target = dir > 0 ? (toCond > 0 ? 2 : 1) : (toDisp > 0 ? 0 : 1);
  const M = ELEM_META[activeElem];
  rings.spawn(focus, { color: M.phaseHex[target], maxRadius: IR + 0.8, life: 0.42, opacity: 0.78 });
  if (target === 2) {
    if (activeElem === WATER) { sfx.play('ice', { vol: 0.8, pitch: 1 }); sfx.play('crack', { vol: 0.35, pitch: 1.6 }); if (froze >= 10) tech('ICE WALL', '#bff0ff'); }
    else if (activeElem === EARTH) { sfx.play('thud', { vol: 0.85, pitch: 0.65 }); if (froze >= 8) tech('STONE MONOLITH', '#78e0b8'); }
    else { sfx.play('zap', { vol: 0.7, pitch: 1.25 }); tech('BLUE PLASMA', '#86d8ff'); }
    sparkle(focus, 14, M.phaseHex[2]);
  } else if (target === 0) {
    sfx.play('whoosh', { vol: 0.4, pitch: 1.6 });
    if (activeElem === WATER) steam(focus, 10, 2);
  } else {
    sfx.play(activeElem === WATER ? 'splash' : activeElem === EARTH ? 'crack' : 'fire', { vol: 0.45, pitch: 1.1 });
  }
  I.rumble(0.28, 0.38, 95);
}

/* ------------------------------------------------------------------ elemental hits */
const DMG_TABLE = {
  water: [0.04, 0.1, 0.5],
  earth: [0.06, 0.28, 0.65],
  fire:  [0.09, 0.22, 0.72],
};
function processElementHits(dt) {
  const dList = dummies.list;
  const eList = enemySys.enemies;

  for (const b of particles) {
    const ud = b.userData;
    if (ud.frozen || ud.hitCd > 0 || ud.lift) continue;
    const v = b.vel;
    const sp2 = v.x * v.x + v.y * v.y + v.z * v.z;
    if (sp2 < 9) continue;
    const p = b.pos;
    const baseDmg = DMG_TABLE[ud.el][ud.st] * (ud.magma > 0.2 ? 1.55 : 1);

    if (sp2 >= 20) {
      for (const d of dList) {
        if (d.dead > 0) continue;
        const dx0 = p.x - d.pos.x, dz0 = p.z - d.pos.z;
        if (dx0 > 1.1 || dx0 < -1.1 || dz0 > 1.1 || dz0 < -1.1) continue;
        const cy = clamp(p.y, d.pos.y + 0.3, d.pos.y + 2.1);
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
        d._dmg += speed * baseDmg;
        d._imp.addScaledVector(v, b.mass * 0.45);
        if (ud.el === FIRE || ud.magma > 0.2) d._burn = 2.5;
        if (ud.el === WATER && ud.st === 2) d._chill = 2.5;
        v.addScaledVector(_a, -vn * 1.15); v.multiplyScalar(0.45);
        ud.hitCd = 0.24;
        if (splashBudget-- > 0) {
          if (ud.el === WATER && ud.st === 2) sparkle(p, 4);
          else if (ud.el === FIRE) sparkle(p, 4, ud.st === 2 ? 0x86d8ff : 0xff9a38);
          else splash(p, 4, 5, ud.el === EARTH ? 0x9c8b70 : 0xcfeeff);
        }
        break;
      }
    }

    for (const e of eList) {
      if (!e.alive || e.dead > 0 || ud.hitCd > 0) continue;
      const ey = e.kind === 'sentinel' ? e.pos.y + 1.4 : e.pos.y;
      const dx = p.x - e.pos.x, dy = p.y - ey, dz = p.z - e.pos.z;
      const rr = e.radius + b.radius + 0.2;
      if (dx * dx + dy * dy + dz * dz < rr * rr) {
        const speed = Math.sqrt(sp2);
        enemySys.damageEnemy(e, speed * baseDmg * 1.5, p, ud.el);
        e.vel.addScaledVector(v, b.mass * 0.05);
        ud.hitCd = 0.28;
        if (e.kind === 'wraith' && ud.el === WATER && ud.st === 1) {
          setPhase(b, 0); steam(p, 5, 1.6); sfx.play('fire', { vol: 0.25, pitch: 0.4, minGap: 0.06 });
        }
        v.multiplyScalar(-0.25);
        break;
      }
    }
  }

  for (const d of dList) {
    if (d._burn > 0 && d.dead <= 0) {
      d._burn -= dt;
      if (Math.random() < dt * 10) fx.emit({ pos: V(d.pos.x + (Math.random() - 0.5) * 0.6, 1.1 + Math.random() * 0.9, d.pos.z + (Math.random() - 0.5) * 0.6), vel: V(0, 1.8, 0), color: 0xff7a22, size: 0.55, life: 0.35 });
    }
    if (d._chill > 0 && d.dead <= 0) {
      d._chill -= dt;
      if (Math.random() < dt * 6) fx.emit({ pos: V(d.pos.x + (Math.random() - 0.5) * 0.6, 1.0 + Math.random() * 0.9, d.pos.z + (Math.random() - 0.5) * 0.6), vel: V(0, 0.3, 0), color: 0xbff4ff, size: 0.3, life: 0.4 });
    }
    d._t -= dt;
    if (d._t > 0 || d._dmg < 0.4) { if (d.dead > 0) { d._dmg = 0; d._imp.set(0, 0, 0); } continue; }
    const im = d._imp.length(), cap = 920;
    if (im > cap) d._imp.multiplyScalar(cap / im);
    const dmg = d._dmg;
    dummies.hit(d, d._imp, dmg, dummies.center(d, _b));
    sfx.play('hit', { vol: Math.min(0.9, 0.25 + dmg / 40), pitch: 0.8 + Math.random() * 0.3 });
    if (dmg > 18) { G.hitStop = Math.min(0.085, 0.025 + dmg / 850); cam.shake(Math.min(0.45, dmg / 90)); I.rumble(Math.min(1, dmg / 50), 0.4, 140); }
    d._dmg = 0; d._imp.set(0, 0, 0); d._t = 0.12;
  }
}

/* ------------------------------------------------------------------ lateUpdate */
let waveN = 0;
G.lateUpdate = (dt, t) => {
  const pb = player.body;
  for (const b of particles) {
    if (!b.userData.frozen) continue;
    const dx0 = pb.pos.x - b.pos.x, dz0 = pb.pos.z - b.pos.z;
    if (dx0 > 1.1 || dx0 < -1.1 || dz0 > 1.1 || dz0 < -1.1) continue;
    const cy = clamp(b.pos.y, pb.pos.y, pb.pos.y + 0.95);
    _a.set(dx0, cy - b.pos.y, dz0);
    const rr = player.radius + b.radius + 0.08;
    const d2 = _a.lengthSq();
    if (d2 > rr * rr) continue;
    const d = Math.sqrt(d2) || 0.001;
    _a.multiplyScalar(1 / d);
    const pen = rr - d;
    if (_a.y > 0.5) { pb.pos.y += pen / Math.max(0.55, _a.y) * 0.9; if (pb.vel.y < 0) pb.vel.y = 0; pb.grounded = true; }
    else { pb.pos.x += _a.x * pen; pb.pos.z += _a.z * pen; const vn = pb.vel.x * _a.x + pb.vel.z * _a.z; if (vn < 0) { pb.vel.x -= _a.x * vn; pb.vel.z -= _a.z * vn; } }
  }
  player._sync(0);

  rootVis += ((rooted ? 1 : 0) - rootVis) * Math.min(1, rdt * 12);
  legs.scale.set(1 + rootVis * 0.7, 1 - rootVis * 0.24, 1 + rootVis * 0.35);
  player.group.position.y = player.feet.y - rootVis * 0.12;
  const moveSpd = Math.hypot(player.vel.x, player.vel.z);
  cape.rotation.x = 0.18 + Math.min(0.65, moveSpd * 0.075) + Math.sin(t * 7) * 0.04;
  rootRing.position.set(player.feet.x, player.feet.y + 0.05, player.feet.z);
  rootRingMat.opacity = rootVis * (0.55 + 0.25 * Math.sin(t * 10));
  rootRing.scale.setScalar(1 + rootVis * 0.28);

  const wantAngle = camPreset === 'cinematic' ? 0.34 : 0.88;
  const wantDist = camPreset === 'cinematic' ? 16.5 : 26;
  cam.angle += (wantAngle - cam.angle) * Math.min(1, rdt * 6);
  cam.distance += (wantDist - cam.distance) * Math.min(1, rdt * 6);

  _a.subVectors(focus, player.feet).setY(0).multiplyScalar(0.42);
  _b.copy(player.feet);
  if (camPreset === 'cinematic') _b.y += 1.45;
  cam.update(rdt, _b, _a);
  engine.followShadow(player.feet);

  liqMat.uniforms.uTime.value = t;
  fireMat.uniforms.uTime.value = t;
  renderElements(t);
  renderFocusAndRibbons(t);
  updateHud();

  const n = Math.max(1, particles.length - frozenN);
  waterLoop.set(Math.min(1, waterMoveSum / 480) * 0.85, 0.72 + Math.min(1, waterMoveSum / n / 18) * 0.8);
  fireLoop.set(Math.min(1, fireMoveSum / 260) * 0.75, 0.7 + Math.min(1, fireMoveSum / n / 18) * 0.6);
  humLoop.set(pullF * Math.min(1, heldN / 36) * 0.32 + pushF * Math.min(1, pushedN / 36) * 0.18, 0.8 + heldN / 150 + pushF * 0.4);
};

function renderElements(t) {
  let nLiq = 0, nIce = 0, nMist = 0, nRock = 0, nMono = 0, nSand = 0, nFire = 0;
  waveN = 0;

  for (const b of particles) {
    const ud = b.userData, p = b.pos, v = b.vel;
    const sp = v.length();

    if (ud.el === WATER) {
      if (ud.st === 1) {
        const r = PR * (ud.held ? 1.68 : 1.48) * (0.92 + 0.16 * Math.sin(t * 9 + ud.seed * 30));
        if (sp > 2.4) {
          _a.copy(v).multiplyScalar(1 / sp); _q.setFromUnitVectors(UP, _a);
          const st = 1 + Math.min(1.45, sp * 0.05);
          _s.set(r / Math.sqrt(st), r * st, r / Math.sqrt(st));
        } else if (b.grounded && !ud.held) { _q.identity(); _s.set(r * 1.5, r * 0.45, r * 1.5); }
        else { _q.identity(); _s.set(r, r, r); }
        _m.compose(p, _q, _s); liqMesh.setMatrixAt(nLiq, _m);
        _col.copy(ud.held ? COL_W_HELD : COL_W_DEEP).lerp(COL_W_FOAM, clamp((sp - 4.5) / 20, 0, 0.88));
        liqMesh.setColorAt(nLiq, _col); nLiq++;
        if (b.grounded && sp > 9 && ud.thrown > 0) { waveN++; if (Math.random() < 0.35) splash(p, 1, 3, 0xe8f7ff, 0.5); }
      } else if (ud.st === 2) {
        const r = PR;
        if (!ud.frozen && sp > 3.5) {
          _a.copy(v).multiplyScalar(1 / sp); _q.setFromUnitVectors(UP, _a);
          _s.set(r * 0.72, r * 2.25, r * 0.72);
        } else { _q.copy(ud.rq); _s.set(r * 1.32, r * 1.62, r * 1.32); }
        _m.compose(p, _q, _s); iceMesh.setMatrixAt(nIce, _m);
        _col.copy(ud.frozen ? COL_ICE : COL_ICE_FLY);
        if (ud.frozen && ud.frozenT > 30) _col.lerp(COL_ICE_MELT, clamp((ud.frozenT - 30) / 6, 0, 1));
        iceMesh.setColorAt(nIce, _col); nIce++;
      } else {
        const r = 0.82 + 0.22 * Math.sin(t * 1.8 + ud.seed * 20);
        _q.identity(); _s.set(r, r * 0.82, r);
        _m.compose(p, _q, _s); mistMesh.setMatrixAt(nMist, _m); nMist++;
        if (Math.random() < 0.11) {
          _ev.set((Math.random() - 0.5) * 0.6 + v.x * 0.3, 0.2, (Math.random() - 0.5) * 0.6 + v.z * 0.3);
          dust.emit({ pos: p, vel: _ev, color: 0xeef6ff, size: 2.7, life: 1.4, drag: 1.2, gravity: 0.05, alpha: 0.2, grow: 1.6 });
        }
      }
    } else if (ud.el === EARTH) {
      if (ud.st === 1) {
        const r = PR * (1.28 + 0.3 * ud.seed);
        _q.copy(ud.rq);
        if (sp > 2) { _a.set(0, 1, 0); ud.rq.premultiply(_q.setFromAxisAngle(_a, sp * 0.01)); _q.copy(ud.rq); }
        _s.set(r, r * 0.9, r * 1.05);
        _m.compose(p, _q, _s); rockMesh.setMatrixAt(nRock, _m);
        _col.copy(ud.held ? COL_ROCK_HELD : COL_ROCK);
        if (ud.magma > 0.05) {
          _col.lerp(COL_MAGMA, ud.magma);
          if (Math.random() < 0.18 * ud.magma) fx.emit({ pos: p, vel: V((Math.random() - 0.5), 1.4, (Math.random() - 0.5)), color: 0xff8428, size: 0.32, life: 0.35 });
        }
        rockMesh.setColorAt(nRock, _col); nRock++;
      } else if (ud.st === 2) {
        const r = PR;
        if (!ud.frozen && sp > 4) {
          _a.copy(v).multiplyScalar(1 / sp); _q.setFromUnitVectors(UP, _a);
          _s.set(r * 0.7, r * 1.65, r * 0.7);
        } else { _q.identity(); _s.set(r * 1.45, r * 1.3, r * 1.45); }
        _m.compose(p, _q, _s); monoMesh.setMatrixAt(nMono, _m);
        _col.copy(ud.frozen ? COL_MONO : COL_MONO_RUNE);
        if (ud.magma > 0.05) _col.lerp(COL_MAGMA, ud.magma * 0.7);
        monoMesh.setColorAt(nMono, _col); nMono++;
      } else {
        const r = 0.72 + 0.18 * Math.sin(t * 2.5 + ud.seed * 20);
        _q.identity(); _s.set(r, r * 0.75, r);
        _m.compose(p, _q, _s); sandMesh.setMatrixAt(nSand, _m); nSand++;
        if (Math.random() < 0.14) dust.emit({ pos: p, vel: V(v.x * 0.35, 0.3, v.z * 0.35), color: COL_SAND, size: 1.9, life: 0.9, drag: 1.5, alpha: 0.25, grow: 1.5 });
      }
    } else {
      const isPlasma = ud.st === 2;
      const isEmber = ud.st === 0;
      const r = PR * (isPlasma ? 1.15 : isEmber ? 1.65 : 1.45) * (0.85 + 0.3 * Math.sin(t * 16 + ud.seed * 25));
      if (sp > 2.5) {
        _a.copy(v).multiplyScalar(1 / sp); _q.setFromUnitVectors(UP, _a);
        const st = 1 + Math.min(isPlasma ? 2.4 : 1.35, sp * (isPlasma ? 0.08 : 0.045));
        _s.set(r / Math.sqrt(st), r * st, r / Math.sqrt(st));
      } else { _q.identity(); _s.set(r, r * 1.15, r); }
      _m.compose(p, _q, _s); fireMesh.setMatrixAt(nFire, _m);
      if (isPlasma) _col.copy(COL_PLASMA).lerp(COL_PLASMA_CORE, clamp(sp / 28, 0.2, 0.95));
      else _col.copy(COL_FLAME).lerp(COL_FLAME_HOT, clamp(sp / 22 + (isEmber ? 0 : 0.2), 0, 0.9));
      fireMesh.setColorAt(nFire, _col); nFire++;
      if (Math.random() < (isPlasma ? 0.45 : 0.3)) {
        fx.emit({
          pos: p,
          vel: V((Math.random() - 0.5) * 1.2, 1.4 + Math.random(), (Math.random() - 0.5) * 1.2),
          color: isPlasma ? 0x9ae8ff : (Math.random() < 0.5 ? 0xff7020 : 0xffd65a),
          size: isPlasma ? 0.55 : 0.72,
          life: 0.3, drag: 1.6, grow: 0.3,
        });
      }
    }
  }

  const meshes = [
    [liqMesh, nLiq], [iceMesh, nIce], [mistMesh, nMist],
    [rockMesh, nRock], [monoMesh, nMono], [sandMesh, nSand], [fireMesh, nFire],
  ];
  for (const [m, cnt] of meshes) {
    m.count = cnt;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  if (waveN >= 10) tech('TIDAL WAVE', '#5fd8ff');
}

const _retCol = new THREE.Color();
function renderFocusAndRibbons(t) {
  const pulling = pullF > 0.03, pushing = pushF > 0.03;
  const M = ELEM_META[activeElem];
  if (strained) _retCol.setHex(0xff4d4d);
  else if (pushing) _retCol.setHex(0xffd26a);
  else if (pulling) _retCol.setHex(M.trim);
  else _retCol.setHex(M.phaseHex[domState]);

  retCoreMat.color.copy(_retCol); retRingMat.color.copy(_retCol); retGlowMat.color.copy(_retCol);
  reticle.position.copy(focus);
  if (strained) reticle.position.x += (Math.random() - 0.5) * 0.12, reticle.position.z += (Math.random() - 0.5) * 0.12;
  retPivot.quaternion.copy(G.camera.quaternion);
  retRing.rotation.z = t * (2.2 + vortexCharge * 6);
  retRing2.rotation.z = -t * (3.1 + vortexCharge * 5);
  retRing3.rotation.z = -t * (3.1 + vortexCharge * 5);
  retCore.rotation.y = t * 3; retCore.rotation.x = t * 2;
  let pulse = 1;
  if (pulling) pulse = 1 - 0.24 * pullF * (0.5 + 0.5 * Math.sin(t * 16));
  if (pushing) pulse = 1 + 0.44 * pushF * (0.5 + 0.5 * Math.sin(t * 20));
  retPivot.scale.setScalar(pulse * (rooted ? 1.24 : 1));
  retGlow.scale.setScalar(1 + (pullF + pushF) * 0.65);

  const ground = engine.surfaceHeight(focus.x, focus.z, focus.y);
  const h = Math.max(0.01, focus.y - ground);
  stem.position.set(focus.x, ground, focus.z); stem.scale.set(1, h, 1);
  stemMat.color.copy(_retCol);
  shadowDisc.position.set(focus.x, ground + 0.025, focus.z);
  shadowDisc.scale.setScalar(0.8 + h * 0.11);
  shadowRing.position.set(focus.x, ground + 0.032, focus.z);
  shadowRing.scale.setScalar(0.8 + h * 0.11);
  shadowRingMat.color.copy(_retCol);

  infRing.position.copy(focus); infRing.scale.setScalar(IR);
  infRingMat.color.copy(_retCol);
  infRingMat.opacity = 0.24 + 0.38 * Math.max(pullF, pushF);
  infGround.position.set(focus.x, ground + 0.036, focus.z); infGround.scale.setScalar(IR);
  infGroundMat.color.copy(_retCol);

  // Dynamic curved Chi-Stream Ribbons from BOTH hands to Focus
  const tetherOp = 0.12 + 0.62 * Math.max(pullF, pushF);
  player.hand('L', _a);
  player.hand('R', _b);
  const camP = G.camera.position;
  _c.lerpVectors(_a, focus, 0.5).addScaledVector(_perp, -0.75 - Math.sin(t * 5) * 0.2); _c.y += 0.35;
  tetherL.setCurve(_a, _c, focus, camP, t, tetherOp, 0.11 + 0.1 * Math.max(pullF, pushF));
  _c.lerpVectors(_b, focus, 0.5).addScaledVector(_perp, 0.75 + Math.cos(t * 5) * 0.2); _c.y += 0.35;
  tetherR.setCurve(_b, _c, focus, camP, t + 1.4, tetherOp, 0.11 + 0.1 * Math.max(pullF, pushF));

  if (heldN >= 3) {
    heldCentroid.multiplyScalar(1 / heldN);
    const whipOp = clamp(0.18 + focusVel.length() * 0.045, 0, 0.78);
    whipRibbon.pushHead(heldCentroid, camP, t, whipOp, 0.36 + Math.min(0.45, heldN * 0.008));
  } else {
    whipRibbon.pushHead(focus, camP, t, 0, 0.2);
  }

  bendLight.position.copy(heldN >= 3 ? heldCentroid : focus);
  bendLight.color.setHex(activeElem === FIRE ? (domState === 2 ? 0x70d8ff : 0xff7a28) : M.trim);
  bendLight.intensity = (pulling || pushing || heldN > 2) ? (activeElem === FIRE ? 16 : 6) * Math.max(0.3, Math.max(pullF, pushF)) : 0;

  strainLine.visible = strained;
  if (strained) {
    const arr = strainLine.geometry.attributes.position.array;
    arr[0] = focus.x; arr[1] = focus.y; arr[2] = focus.z;
    arr[3] = rawFocus.x; arr[4] = rawFocus.y; arr[5] = rawFocus.z;
    strainLine.geometry.attributes.position.needsUpdate = true;
  }
}

function updateHud() {
  const M = ELEM_META[activeElem];
  const tot = stateCounts[0] + stateCounts[1] + stateCounts[2];
  if (tot > 0) {
    let best = 1;
    for (let i = 0; i < 3; i++) if (stateCounts[i] > stateCounts[best]) best = i;
    domState = best; domFrac = stateCounts[best] / tot;
  } else domFrac = 0;

  mMass.set(heldN / 100); mMass.label(`${M.label} held · ${heldN}`); mMass.color(M.phaseCss[1]);
  mPull.set(pullF); mPull.label(`Pull ${Math.round(pullF * 100)}%${rooted ? ' ×2' : ''}`);
  mPush.set(pushF); mPush.label(`Push ${Math.round(pushF * 100)}%${rooted ? ' ×2' : ''}`);
  mState.set(tot > 0 ? domFrac : 0); mState.color(M.phaseCss[domState]);
  mState.label(tot > 0 ? `${M.phases[domState]} (${tot})` : 'Phase · pull matter');
  mHp.set(hp / 100); mHp.label(`HP ${Math.round(hp)}`);
  for (let i = 0; i < 3; i++) pillEls[i].classList.toggle('on', tot > 0 ? domState === i : i === 1);

  if (enemySys.trial.active) {
    trialBanner.classList.add('show');
    const rem = enemySys.enemies.filter(e => !e.permanent && e.alive).length;
    trialBanner.textContent = `SPIRIT TRIAL · WAVE ${enemySys.trial.wave} · FOES ${rem} · SCORE ${enemySys.trial.score}`;
  } else {
    trialBanner.classList.remove('show');
  }

  const reach = focus.distanceTo(_chest);
  hud.setStatus(
    `Matter ${particles.length}/${MAX_PARTICLES} · solid ${frozenN} · view <b>${camPreset === 'cinematic' ? '3/4' : 'Iso'}</b><br>` +
    `Focus h ${focus.y.toFixed(1)} m · reach ${reach.toFixed(1)}/${REACH}` +
    `${strained ? ' <b style="color:#ff6a6a">STRAIN</b>' : ''}${rooted ? ' · <b style="color:#ffd27a">ROOTED</b>' : ''}${vortexCharge > 0.5 ? ' · <b style="color:#9fe6ff">VORTEX</b>' : ''}<br>` +
    `Damage ${Math.round(dummies.totalDamage)} · Strike the northern Gong for Spirit Trial`
  );
}

G.start();

window.__P2 = {
  setElement, toggleCameraPreset, changeState,
  ringGong: () => { if (arena.gong.ring(1.5)) enemySys.trial.startOrNext(); },
  getState: () => ({
    elem: activeElem, camPreset, particles: particles.length, heldN, frozenN,
    trialWave: enemySys.trial.wave, enemies: enemySys.enemies.length,
    dmg: dummies.totalDamage, device: I.activeDevice,
  }),
};
