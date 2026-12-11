// Renderer, scene, arena and main loop.
import * as THREE from 'three';

function makeGroundTexture() {
  const s = 512;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = '#6f6556'; g.fillRect(0, 0, s, s);
  // noisy stone flecks
  for (let i = 0; i < 9000; i++) {
    const v = 90 + Math.random() * 40 | 0;
    g.fillStyle = `rgba(${v + 20},${v + 10},${v - 5},${Math.random() * 0.25})`;
    g.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  // tile seams
  g.strokeStyle = 'rgba(40,32,24,0.55)'; g.lineWidth = 3;
  const n = 4;
  for (let i = 0; i <= n; i++) {
    g.beginPath(); g.moveTo(i * s / n, 0); g.lineTo(i * s / n, s); g.stroke();
    g.beginPath(); g.moveTo(0, i * s / n); g.lineTo(s, i * s / n); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(24, 24);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * createEngine(opts) -> engine
 *  opts.arenaRadius (default 40)
 *  opts.props (default true): pillars + cover walls
 *  opts.background: hex sky color
 * engine fields: THREE, renderer, scene, camera, canvas, arenaRadius, boxes (static AABBs {min,max,mesh}),
 *   onFrame(fn(dt, time)), start(), addBox(cx, cy, cz, sx, sy, sz, color) -> box
 */
export function createEngine(opts = {}) {
  const arenaRadius = opts.arenaRadius ?? 40;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.id = 'game';
  canvas.tabIndex = 0;
  document.body.appendChild(canvas);

  const scene = new THREE.Scene();
  const sky = new THREE.Color(opts.background ?? 0x9fb8c9);
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, 45, 130);

  const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(0, 6, 12);

  // Lights
  const hemi = new THREE.HemisphereLight(0xdfefff, 0x5a4a38, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  sun.position.set(25, 40, 15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 120;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);

  // Ground
  const groundMat = new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 0.95, metalness: 0 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(arenaRadius + 60, 96), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Arena rim (visual boundary)
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.9 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(arenaRadius + 0.6, 0.6, 8, 96), rimMat);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.2; rim.receiveShadow = true; rim.castShadow = true;
  scene.add(rim);
  // distant mountains for depth
  const mMat = new THREE.MeshStandardMaterial({ color: 0x7d8f86, roughness: 1, flatShading: true });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + Math.random() * 0.2;
    const h = 18 + Math.random() * 30;
    const m = new THREE.Mesh(new THREE.ConeGeometry(14 + Math.random() * 10, h, 5), mMat);
    m.position.set(Math.cos(a) * 110, h / 2 - 2, Math.sin(a) * 110);
    m.rotation.y = Math.random() * 3;
    scene.add(m);
  }

  const boxes = [];
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9c8f7c, roughness: 0.85 });
  function addBox(cx, cy, cz, sx, sy, sz, color) {
    const mat = color !== undefined ? new THREE.MeshStandardMaterial({ color, roughness: 0.85 }) : stoneMat;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    const box = {
      min: new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2),
      max: new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2),
      mesh,
    };
    boxes.push(box);
    return box;
  }
  if (opts.props !== false) {
    // pillars
    const R = arenaRadius * 0.62;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      addBox(Math.cos(a) * R, 3, Math.sin(a) * R, 2.2, 6, 2.2);
    }
    // low cover walls
    addBox(-10, 0.75, -6, 6, 1.5, 1);
    addBox(12, 0.75, 4, 1, 1.5, 6);
    addBox(4, 0.5, -16, 8, 1, 1);
    // a raised platform
    addBox(-16, 1, 12, 7, 2, 7, 0x8d8270);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const frameFns = [];
  const clock = new THREE.Clock();
  let time = 0;
  let paused = false;

  const engine = {
    THREE, renderer, scene, camera, canvas, sun, arenaRadius, boxes, addBox,
    get time() { return time; },
    timeScale: 1,
    get paused() { return paused; },
    set paused(v) { paused = v; },
    onFrame(fn) { frameFns.push(fn); },
    start() {
      const loop = () => {
        requestAnimationFrame(loop);
        let dt = Math.min(clock.getDelta(), 1 / 30);
        dt *= engine.timeScale;
        if (!paused) {
          time += dt;
          for (const fn of frameFns) fn(dt, time);
        }
        // keep sun shadow centered near the camera focus
        renderer.render(scene, camera);
      };
      loop();
    },
    /** keep the shadow frustum centred on a point (call each frame with player pos) */
    followShadow(p) {
      sun.position.set(p.x + 25, p.y + 40, p.z + 15);
      sun.target.position.copy(p);
    },
    /** height of solid surface at (x,z) below y (ground or box tops) */
    surfaceHeight(x, z, belowY = Infinity) {
      let h = 0;
      for (const b of boxes) {
        if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.max.y <= belowY + 0.01 && b.max.y > h) h = b.max.y;
      }
      return h;
    },
  };
  return engine;
}

export { THREE };
