// Procedural textures, Sky/PMREM environment, animated pool water shader, flowing elemental ribbons, and faceted ice geometry.
import * as THREE from 'three';

/* ---------------- Procedural PBR Canvas Textures ---------------- */
export function makeCourtyardTextures() {
  const s = 1024;
  const colC = document.createElement('canvas'); colC.width = colC.height = s;
  const g = colC.getContext('2d');
  const bumpC = document.createElement('canvas'); bumpC.width = bumpC.height = s;
  const bg = bumpC.getContext('2d');

  // Warm weathered sandstone base
  g.fillStyle = '#7e7363';
  g.fillRect(0, 0, s, s);
  bg.fillStyle = '#909090';
  bg.fillRect(0, 0, s, s);

  const tiles = 8;
  const step = s / tiles;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const x = tx * step, y = ty * step;
      const shade = ((tx * 37 + ty * 91) % 19) - 9;
      const r = 128 + shade, gr = 117 + shade, b = 101 + shade;
      g.fillStyle = `rgb(${r},${gr},${b})`;
      g.fillRect(x + 3, y + 3, step - 6, step - 6);

      // Subtle beveled tile height
      const grad = bg.createLinearGradient(x, y, x + step, y + step);
      grad.addColorStop(0, '#c8c8c8');
      grad.addColorStop(0.5, '#a8a8a8');
      grad.addColorStop(1, '#848484');
      bg.fillStyle = grad;
      bg.fillRect(x + 4, y + 4, step - 8, step - 8);

      // Subtle inner carved border on alternating tiles
      if ((tx + ty) % 2 === 0) {
        g.strokeStyle = 'rgba(65,58,48,0.28)';
        g.lineWidth = 2;
        g.strokeRect(x + 12, y + 12, step - 24, step - 24);
      }
      // Subtle moss tucked in corners
      if (((tx * 17 + ty * 29) % 5) === 0) {
        g.fillStyle = 'rgba(72,96,62,0.34)';
        g.beginPath();
        g.arc(x + 6, y + 6, 10 + ((tx + ty) % 9), 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // Stone grain & speckles
  for (let i = 0; i < 16000; i++) {
    const px = Math.random() * s, py = Math.random() * s;
    const v = 90 + Math.random() * 60;
    g.fillStyle = `rgba(${v + 16},${v + 8},${v - 4},${Math.random() * 0.22})`;
    g.fillRect(px, py, 2 + Math.random() * 3, 2 + Math.random() * 3);
    const bv = 100 + Math.random() * 80 | 0;
    bg.fillStyle = `rgba(${bv},${bv},${bv},0.16)`;
    bg.fillRect(px, py, 2, 2);
  }

  // Deep mortar grout lines
  g.strokeStyle = 'rgba(38,34,29,0.75)';
  g.lineWidth = 5;
  bg.strokeStyle = '#202020';
  bg.lineWidth = 6;
  for (let i = 0; i <= tiles; i++) {
    const p = i * step;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, s); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(s, p); g.stroke();
    bg.beginPath(); bg.moveTo(p, 0); bg.lineTo(p, s); bg.stroke();
    bg.beginPath(); bg.moveTo(0, p); bg.lineTo(s, p); bg.stroke();
  }

  const map = new THREE.CanvasTexture(colC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(14, 14);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(14, 14);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

export function makeSanctuaryOverlayTexture() {
  const s = 1024;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  const cx = s / 2, cy = s / 2;
  g.clearRect(0, 0, s, s);

  // Concentric inlaid bronze & jade temple rings
  const ring = (r, w, col) => {
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  };
  ring(470, 14, 'rgba(182,150,96,0.45)');
  ring(454, 4, 'rgba(72,132,126,0.5)');
  ring(310, 8, 'rgba(182,150,96,0.35)');
  ring(168, 6, 'rgba(72,132,126,0.42)');

  // 8-fold compass spokes
  g.strokeStyle = 'rgba(182,150,96,0.28)';
  g.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 168, cy + Math.sin(a) * 168);
    g.lineTo(cx + Math.cos(a) * 454, cy + Math.sin(a) * 454);
    g.stroke();
  }
  // Ornamental notches around outer ring
  g.fillStyle = 'rgba(205,176,120,0.42)';
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    g.save();
    g.translate(cx + Math.cos(a) * 462, cy + Math.sin(a) * 462);
    g.rotate(a);
    g.fillRect(-3, -6, 6, 12);
    g.restore();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ---------------- Spirit Oasis Golden-Hour Sky + PMREM Environment ---------------- */
const SKY_VERT = `
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SKY_FRAG = `
varying vec3 vWorldDir;
uniform vec3 uSunDir;
uniform float uTime;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
  return v;
}

void main() {
  vec3 d = normalize(vWorldDir);
  float h = clamp(d.y, 0.0, 1.0);

  // Golden-hour Spirit Oasis palette: warm peach-gold horizon -> teal-cerulean mid -> deep twilight indigo zenith
  vec3 horizon = vec3(0.95, 0.72, 0.52);
  vec3 midSky  = vec3(0.28, 0.54, 0.74);
  vec3 zenith  = vec3(0.09, 0.17, 0.34);
  vec3 ground  = vec3(0.18, 0.16, 0.14);

  vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, h));
  col = mix(col, zenith, smoothstep(0.22, 0.85, h));
  if (d.y < 0.0) col = mix(horizon * 0.65, ground, smoothstep(0.0, -0.25, d.y));

  // Sun disk & warm atmospheric scattering
  vec3 sdir = normalize(uSunDir);
  float sunAmt = max(dot(d, sdir), 0.0);
  col += vec3(1.0, 0.68, 0.35) * pow(sunAmt, 6.0) * 0.45;
  col += vec3(1.0, 0.92, 0.75) * pow(sunAmt, 160.0) * 1.4;

  // Soft painterly clouds
  if (d.y > 0.03) {
    vec2 uv = d.xz / (d.y + 0.16) * 1.4 + vec2(uTime * 0.008, -uTime * 0.004);
    float cl = smoothstep(0.46, 0.78, fbm(uv));
    vec3 clCol = mix(vec3(0.96, 0.86, 0.78), vec3(1.0, 0.72, 0.48), pow(sunAmt, 2.0));
    col = mix(col, clCol, cl * 0.42 * smoothstep(0.03, 0.2, d.y));
  }

  gl_FragColor = vec4(col, 1.0);
}`;

export function setupOasisEnvironment(renderer, scene, sun) {
  const sunDir = new THREE.Vector3(28, 22, -24).normalize();
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uSunDir: { value: sunDir },
      uTime: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(220, 32, 20), skyMat);
  scene.add(skyDome);

  // Bake sky into PMREM environment map for lustrous reflections on water, ice, bronze & wet stone
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMat);
  envScene.add(envSky);
  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();

  // Warm golden-hour sun + cool sky fill
  sun.color.setHex(0xffdfba);
  sun.intensity = 2.8;
  scene.fog = new THREE.FogExp2(0x9caeb8, 0.0072);
  scene.background = new THREE.Color(0x88a2b4);

  return {
    skyMat,
    sunDir,
    update(t) { skyMat.uniforms.uTime.value = t; },
  };
}

/* ---------------- Animated Caustic & Ripple Water Pool Shader ---------------- */
const POOL_VERT = `
uniform float uTime;
uniform vec4 uRipples[4]; // xyz = world pos, w = start time
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormal;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float wave = sin(wp.x * 2.1 + uTime * 2.2) * 0.018 + cos(wp.z * 2.4 - uTime * 1.9) * 0.016;
  for (int i = 0; i < 4; i++) {
    float age = uTime - uRipples[i].w;
    if (age > 0.0 && age < 2.4) {
      float d = length(wp.xz - uRipples[i].xz);
      float ring = sin((d - age * 3.8) * 9.0) * exp(-d * 0.55) * exp(-age * 1.4);
      wave += ring * 0.055;
    }
  }
  wp.y += wave;
  vWorldPos = wp.xyz;
  vNormal = normalize(vec3(
    -cos(wp.x * 2.1 + uTime * 2.2) * 0.04,
    1.0,
    sin(wp.z * 2.4 - uTime * 1.9) * 0.04
  ));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const POOL_FRAG = `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec4 uRipples[4];
uniform float uFill;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormal;

float causticLayer(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float minD = 1.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 n = vec2(float(x), float(y));
      vec2 pt = fract(sin(vec2(dot(i + n, vec2(127.1, 311.7)), dot(i + n, vec2(269.5, 183.3)))) * 43758.5453);
      pt = 0.5 + 0.45 * sin(t + 6.2831 * pt);
      minD = min(minD, length(n + pt - f));
    }
  }
  return pow(minD, 2.6);
}

void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0) discard;

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec2 wp = vWorldPos.xz;

  // Dual animated ripple normal perturbation
  float nx = sin(wp.x * 3.4 + uTime * 2.6) * cos(wp.y * 2.9 - uTime * 2.1) * 0.14;
  float nz = cos(wp.x * 3.1 - uTime * 2.3) * sin(wp.y * 3.6 + uTime * 2.5) * 0.14;
  float rippleFoam = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = uTime - uRipples[i].w;
    if (age > 0.0 && age < 2.4) {
      vec2 diff = wp - uRipples[i].xz;
      float d = length(diff) + 0.001;
      float env = exp(-d * 0.5) * exp(-age * 1.35);
      float ph = (d - age * 3.8) * 10.0;
      float wv = cos(ph) * env * 0.28;
      nx += (diff.x / d) * wv;
      nz += (diff.y / d) * wv;
      rippleFoam += max(0.0, sin(ph)) * env * 0.55;
    }
  }
  vec3 N = normalize(vNormal + vec3(nx, 0.0, nz));

  // Caustics dancing beneath the surface
  float caust = causticLayer(wp * 1.35 + vec2(uTime * 0.18, -uTime * 0.12), uTime * 1.6)
              + causticLayer(wp * 2.05 - vec2(uTime * 0.14, uTime * 0.2), uTime * 1.3) * 0.6;

  // Depth gradient from shallow turquoise rim to deep sapphire centre
  vec3 shallowCol = vec3(0.16, 0.62, 0.72);
  vec3 deepCol    = vec3(0.04, 0.24, 0.44);
  vec3 baseCol = mix(deepCol, shallowCol, smoothstep(0.25, 0.96, r));
  baseCol += vec3(0.26, 0.72, 0.88) * caust * (0.55 + 0.35 * uFill);

  // Fresnel sky reflection + crisp golden sun specular
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  vec3 skyRefl = vec3(0.68, 0.82, 0.94);
  vec3 col = mix(baseCol, skyRefl, fresnel * 0.68);

  vec3 H = normalize(normalize(uSunDir) + V);
  float spec = pow(max(dot(N, H), 0.0), 96.0);
  col += vec3(1.0, 0.93, 0.78) * spec * 1.35;

  // Shoreline & interactive ripple foam
  float edgeFoam = smoothstep(0.84, 0.98, r) * (0.45 + 0.35 * sin(atan(c.y, c.x) * 14.0 + uTime * 2.5));
  col = mix(col, vec3(0.88, 0.97, 1.0), clamp(edgeFoam * 0.6 + rippleFoam, 0.0, 0.85));

  float alpha = mix(0.82, 0.95, fresnel) * smoothstep(1.0, 0.93, r);
  gl_FragColor = vec4(col, alpha);
}`;

export function createPoolMaterial(sunDir) {
  return new THREE.ShaderMaterial({
    vertexShader: POOL_VERT,
    fragmentShader: POOL_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone() },
      uFill: { value: 1 },
      uRipples: {
        value: [
          new THREE.Vector4(0, 0, 0, -10),
          new THREE.Vector4(0, 0, 0, -10),
          new THREE.Vector4(0, 0, 0, -10),
          new THREE.Vector4(0, 0, 0, -10),
        ],
      },
    },
    transparent: true,
    depthWrite: false,
  });
}

/* ---------------- Faceted Crystalline Ice Shard Geometry ---------------- */
export function makeIceCrystalGeometry() {
  // Elongated double-terminated hexagonal prism crystal
  const pts = [];
  const sides = 6;
  const pushTri = (a, b, c) => { pts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); };
  const top = new THREE.Vector3(0, 1.35, 0);
  const bot = new THREE.Vector3(0, -1.0, 0);
  const ringTop = [], ringBot = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const rad = 0.62 + (i % 2) * 0.08;
    ringTop.push(new THREE.Vector3(Math.cos(a) * rad, 0.45, Math.sin(a) * rad));
    ringBot.push(new THREE.Vector3(Math.cos(a + 0.12) * (rad * 0.86), -0.42, Math.sin(a + 0.12) * (rad * 0.86)));
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    pushTri(top, ringTop[j], ringTop[i]);
    pushTri(ringTop[i], ringTop[j], ringBot[j]);
    pushTri(ringTop[i], ringBot[j], ringBot[i]);
    pushTri(bot, ringBot[i], ringBot[j]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  geo.computeVertexNormals();
  return geo;
}

/* ---------------- Flowing Elemental Ribbon Mesh (whips, streams, tethers) ---------------- */
const RIBBON_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const RIBBON_FRAG = `
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
  float edge = smoothstep(0.0, 0.45, across);
  float along = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.12, vUv.x);
  float streak = 0.65 + 0.35 * sin(vUv.x * 18.0 - uTime * 16.0 + vUv.y * 5.0);
  vec3 col = mix(uColorA, uColorB, pow(across, 1.6) * streak);
  float a = edge * along * uOpacity * (0.7 + 0.3 * streak);
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
}`;

export class FlowRibbon {
  constructor(scene, segments = 22, { colorA = 0x2aa8ff, colorB = 0xe8fbff, width = 0.45, additive = false } = {}) {
    this.N = segments;
    this.width = width;
    this.pts = [];
    for (let i = 0; i < segments; i++) this.pts.push(new THREE.Vector3());
    this.posArr = new Float32Array(segments * 2 * 3);
    const uvArr = new Float32Array(segments * 2 * 2);
    const idx = [];
    for (let i = 0; i < segments; i++) {
      const u = i / (segments - 1);
      uvArr[i * 4 + 0] = u; uvArr[i * 4 + 1] = 0;
      uvArr[i * 4 + 2] = u; uvArr[i * 4 + 3] = 1;
      if (i < segments - 1) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, b, c, b, d, c);
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    this.geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new THREE.Color(colorA) },
        uColorB: { value: new THREE.Color(colorB) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
    scene.add(this.mesh);
    this._t = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._v = new THREE.Vector3();
  }

  setColors(a, b) {
    this.mat.uniforms.uColorA.value.setHex(a);
    this.mat.uniforms.uColorB.value.setHex(b);
  }

  /** Set ribbon along a quadratic Bezier curve from p0 -> ctrl -> p2 */
  setCurve(p0, ctrl, p2, cameraPos, t, opacity, width = this.width) {
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uOpacity.value = opacity;
    this.mesh.visible = opacity > 0.015;
    if (!this.mesh.visible) return;
    for (let i = 0; i < this.N; i++) {
      const k = i / (this.N - 1), ik = 1 - k;
      this.pts[i].set(
        ik * ik * p0.x + 2 * ik * k * ctrl.x + k * k * p2.x,
        ik * ik * p0.y + 2 * ik * k * ctrl.y + k * k * p2.y,
        ik * ik * p0.z + 2 * ik * k * ctrl.z + k * k * p2.z
      );
    }
    this._build(cameraPos, width);
  }

  /** Push a new head point for a trailing whip ribbon */
  pushHead(p, cameraPos, t, opacity, width = this.width) {
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uOpacity.value = opacity;
    this.mesh.visible = opacity > 0.015;
    if (!this.mesh.visible) return;
    for (let i = this.N - 1; i > 0; i--) this.pts[i].copy(this.pts[i - 1]);
    this.pts[0].copy(p);
    this._build(cameraPos, width);
  }

  reset(p) { for (const pt of this.pts) pt.copy(p); }

  _build(cameraPos, width) {
    const arr = this.posArr;
    for (let i = 0; i < this.N; i++) {
      const p = this.pts[i];
      const prev = this.pts[Math.max(0, i - 1)];
      const next = this.pts[Math.min(this.N - 1, i + 1)];
      this._t.subVectors(next, prev);
      if (this._t.lengthSq() < 1e-6) this._t.set(0, 1, 0);
      else this._t.normalize();
      this._v.subVectors(cameraPos, p).normalize();
      this._s.crossVectors(this._t, this._v);
      if (this._s.lengthSq() < 1e-6) this._s.set(1, 0, 0);
      else this._s.normalize();
      const k = i / (this.N - 1);
      const w = width * Math.sin(k * Math.PI) * (0.45 + 0.55 * (1 - k));
      const idx = i * 6;
      arr[idx + 0] = p.x + this._s.x * w; arr[idx + 1] = p.y + this._s.y * w; arr[idx + 2] = p.z + this._s.z * w;
      arr[idx + 3] = p.x - this._s.x * w; arr[idx + 4] = p.y - this._s.y * w; arr[idx + 5] = p.z - this._s.z * w;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

/* ---------------- Volumetric Fresnel Fire Shader (InstancedMesh, zero hard edges!) ---------------- */
const FIRE_VERT = `
uniform float uTime;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying vec3 vInstCol;
varying vec3 vLocalPos;
void main() {
  vLocalPos = position;
  #ifdef USE_INSTANCING_COLOR
    vInstCol = instanceColor;
  #else
    vInstCol = vec3(1.0, 0.5, 0.15);
  #endif
  // Subtle organic flame flicker displacement
  vec3 pos = position;
  float wob = sin(pos.y * 5.0 - uTime * 15.0 + pos.x * 4.0) * 0.12;
  pos.x += wob;
  pos.z += cos(pos.y * 4.5 - uTime * 13.0 + pos.z * 4.0) * 0.12;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
  vNormalV = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const FIRE_FRAG = `
uniform float uTime;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying vec3 vInstCol;
varying vec3 vLocalPos;
void main() {
  float ndv = clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0);
  // Soft feathery edge falloff so overlapping flame puffs blend seamlessly
  float core = pow(ndv, 1.65);
  float flicker = 0.82 + 0.18 * sin(vLocalPos.y * 9.0 - uTime * 22.0 + vLocalPos.x * 6.0);
  // Detect Blue Plasma vs Orange Flame from instance color's blue channel
  float isPlasma = smoothstep(0.45, 0.75, vInstCol.b);
  vec3 outerFlame = mix(vec3(0.95, 0.22, 0.02), vec3(0.08, 0.45, 1.0), isPlasma);
  vec3 midFlame   = mix(vec3(1.0, 0.58, 0.12), vec3(0.35, 0.82, 1.0), isPlasma);
  vec3 hotCore    = mix(vec3(1.0, 0.94, 0.65), vec3(0.92, 0.99, 1.0), isPlasma);
  vec3 col = mix(outerFlame, midFlame, smoothstep(0.1, 0.55, core));
  col = mix(col, hotCore, smoothstep(0.55, 0.92, core));
  float alpha = pow(ndv, 1.85) * 0.78 * flicker;
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col * (0.9 + 0.4 * core), alpha);
}`;

export function createFireMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: FIRE_VERT,
    fragmentShader: FIRE_FRAG,
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/* ---------------- Glossy Subsurface-Scattered Liquid Water Shader (InstancedMesh) ---------------- */
const WATER_VERT = `
uniform float uTime;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec3 vInstCol;
void main() {
  #ifdef USE_INSTANCING_COLOR
    vInstCol = instanceColor;
  #else
    vInstCol = vec3(0.15, 0.55, 0.9);
  #endif
  vec3 pos = position;
  float rip = sin(pos.x * 4.5 + uTime * 7.0) * cos(pos.z * 4.5 - uTime * 6.0) * 0.06;
  pos += normal * rip;
  vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FRAG = `
uniform vec3 uSunDir;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec3 vInstCol;
void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndv, 2.6);
  float diff = max(dot(N, L), 0.0);
  // Rich deep sapphire core -> luminous turquoise subsurface scatter -> bright sky/foam Fresnel rim
  vec3 deep = vInstCol * vec3(0.28, 0.58, 0.85);
  vec3 sss  = vInstCol * vec3(0.52, 0.98, 1.15);
  vec3 col = mix(deep, sss, 0.35 + 0.55 * diff);
  vec3 rimCol = vec3(0.75, 0.94, 1.0);
  col = mix(col, rimCol, fresnel * 0.72);
  // Crisp golden-hour specular highlight
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 80.0);
  col += vec3(1.0, 0.95, 0.84) * spec * 1.45;
  float alpha = mix(0.78, 0.96, fresnel);
  gl_FragColor = vec4(col, alpha);
}`;

export function createLiquidMaterial(sunDir) {
  return new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone() },
    },
    transparent: true,
    depthWrite: true,
  });
}
