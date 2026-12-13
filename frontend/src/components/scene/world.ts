import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  Euler,
  Fog,
  Group,
  HemisphereLight,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  Quaternion,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";
import {
  badgeGeometry,
  bangka,
  bird,
  bush,
  cat,
  CAT_COATS,
  clinic,
  cloud,
  dog,
  DOG_COATS,
  house,
  hut,
  karst,
  lamp,
  merge,
  palm,
  perchedBird,
  pier,
  pinGeometry,
  rock,
  shadeTree,
  shelter,
  type Animal,
  type Parts,
} from "./models";

/*
 * AniMap's island: a small Philippine barangay with an animal shelter, a vet clinic and nipa huts,
 * aspins and puspins about, and map pins over the animals in need, in the same colors as the real
 * map's markers. Day in light mode; in dark mode a moonlit night with lit windows and fireflies.
 * Built with three.js from plain shapes (models.ts); nothing is downloaded.
 */

export type SceneVariant = "auth" | "home";

export type WorldOptions = {
  variant: SceneVariant;
  night: boolean;
  /** Reduced motion: draw still frames only. */
  still: boolean;
  /** Phones and modest computers: no shadows, fewer particles, a lower resolution. */
  lite: boolean;
  /** The first frame is on screen. */
  onReady: () => void;
  /** The browser took the drawing context away (it stays on the backdrop). */
  onLost: () => void;
};

/** A box on the screen, in CSS pixels from the top left of the canvas. */
export type Stage = { x: number; y: number; w: number; h: number };

export type World = {
  setNight(night: boolean): void;
  /**
   * The canvas's size, and the page's stage for the island: a box to fill, null when the page has one
   * but hides it (its wide layout is on), or nothing to let the screen's shape decide.
   */
  resize(width: number, height: number, stage?: Stage | null): void;
  /** Where the pointer is, from -1 to 1 across the window, for a little parallax. */
  pointer(x: number, y: number): void;
  setActive(active: boolean): void;
  dispose(): void;
};

// The map's marker colors (components/map/icons.ts), so the pins read the same as on the map.
const PIN = { rescue: "#eb6834", shelter: "#1baf7a", lost: "#e87ba4", vet: "#6250d6" } as const;

const palette = (p: Record<string, string>) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, new Color(v)])) as Record<keyof typeof DAY, Color>;
const DAY = {
  skyTop: "#6faee0",
  skyHorizon: "#f7e5c6",
  skyGround: "#d9e9df",
  glow: "#ffe2a0",
  fog: "#ecdfc6",
  hemiSky: "#fffaf0",
  hemiGround: "#8aac76",
  key: "#fff1d8",
  water: "#2aa3b8",
  waterSpec: "#ffffff",
  shallow: "#74d6cb",
  windows: "#3e4c55",
  brand: "#1f7a5e",
};
const NIGHT: typeof DAY = {
  skyTop: "#03070e",
  skyHorizon: "#0f312d",
  skyGround: "#06120f",
  glow: "#cfe0ff",
  fog: "#0c221f",
  hemiSky: "#486ea3",
  hemiGround: "#0a1711",
  key: "#a4bdff",
  water: "#0d4553",
  waterSpec: "#a8c8ff",
  shallow: "#1b6467",
  windows: "#ffc65c",
  brand: "#2e9e7c",
};
const D = palette(DAY);
const N = palette(NIGHT);

const SUN_LIGHT = new Vector3(-9, 16, 11).normalize();
const MOON_LIGHT = new Vector3(-6, 15, 3).normalize();

/**
 * How the island sits in the frame: field of view, its share of the screen's width and height, a lens
 * shift (sx, sy) that moves it across the screen, and the camera's angle. The sun or moon shows at
 * `sky`, and limestone islands stand near the horizon at `karst`, as [across the screen, distance], all
 * placed in screen terms (-1 to 1) so they keep clear of the page's text.
 */
type Frame = { fov: number; width: number; height: number; sx: number; sy: number; yaw: number; elev: number; sky: [number, number]; karst: [number, number][] };
const FRAMES: Record<SceneVariant, { wide: Frame; narrow: Frame }> = {
  // Wide: the island bottom left under the headline, which sits over the sky; the sign-in card on the right.
  // Narrow: the island at the top, above the card.
  auth: {
    wide: {
      fov: 40, width: 0.41, height: 0.34, sx: -0.36, sy: -0.62, yaw: 0.34, elev: 0.255, sky: [0.04, 0.72],
      karst: [[-1.04, 560], [-0.08, 640], [0.06, 520], [0.2, 700], [0.62, 600], [0.98, 540]],
    },
    narrow: {
      fov: 44, width: 1.0, height: 0.3, sx: 0, sy: 0.4, yaw: 0.3, elev: 0.3, sky: [0.55, 0.8],
      karst: [[-0.92, 540], [-0.6, 680], [0.64, 560], [0.95, 660]],
    },
  },
  // Wide: the island on the right of the headline. Narrow: below the text.
  home: {
    wide: {
      fov: 40, width: 0.48, height: 0.7, sx: 0.42, sy: -0.12, yaw: 0.34, elev: 0.23, sky: [0.66, 0.74],
      karst: [[-0.08, 600], [0.12, 500], [0.4, 700], [0.7, 620], [0.93, 540]],
    },
    narrow: {
      fov: 44, width: 1.0, height: 0.36, sx: 0, sy: -0.5, yaw: 0.3, elev: 0.3, sky: [0.86, -1],
      karst: [[-0.97, 560], [0.92, 520]],
    },
  },
};
/** A frame that fits the island into a box on the screen. */
function onStage(base: Frame, s: Stage, width: number, height: number): Frame {
  return {
    ...base,
    sx: ((s.x + s.w / 2) / width) * 2 - 1,
    // The island's middle sits below the middle of what shows, as the palms and pins rise above it.
    sy: 1 - ((s.y + s.h * 0.6) / height) * 2,
    width: s.w / width,
    height: s.h / height,
  };
}

/** The island's size as the camera sees it (world units), pins and palms included. */
const ISLAND = { w: 30, h: 14 };
const FOCUS = new Vector3(0.5, 1.2, 1.2);

const smooth = (a: number, b: number, x: number) => {
  const t = MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = (dx: number, dz: number, s: number) => Math.exp(-(dx * dx + dz * dz) / s);

/** A repeatable random sequence, so the island is the same on every visit. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ground height before building sites are leveled: a beach all round, hills at the back. */
function rawHeight(x: number, z: number) {
  const a = Math.atan2(z, x);
  const coast = 10.4 + 1.0 * Math.sin(3 * a + 0.6) + 0.6 * Math.sin(5 * a + 1.9) + 0.35 * Math.sin(8 * a + 0.3);
  const land = 1 - smooth(0.76, 1.05, Math.hypot(x * 0.8, z) / coast);
  const hills = 3.6 * gauss(x - 2.2, z + 5.8, 13) + 2.4 * gauss(x + 5.6, z + 4.6, 8) + 1.3 * gauss(x - 8.4, z + 1.8, 5);
  const bumps = 0.14 * Math.sin(x * 1.25 + 0.7) * Math.cos(z * 1.05 + 0.4);
  return -1.7 + land * 2.15 + (hills + bumps) * smooth(0.3, 0.85, land);
}

// Building sites, leveled so the houses sit flat.
const SITES = {
  shelter: { x: 0.6, z: 1.4, r: 2.6, turn: 0 },
  hutA: { x: -4.6, z: 2.6, r: 1.4, turn: 0.35 },
  hutB: { x: 4.8, z: 2.0, r: 1.4, turn: -0.45 },
  houseA: { x: -2.6, z: -2.3, r: 1.3, turn: 0.15 },
  houseB: { x: 3.9, z: -2.4, r: 1.3, turn: -0.25 },
  clinic: { x: -7.0, z: -0.6, r: 1.4, turn: 0.55 },
};
const sites = Object.values(SITES).map((s) => ({ ...s, h: rawHeight(s.x, s.z) }));

function heightAt(x: number, z: number) {
  let h = rawHeight(x, z);
  for (const s of sites) h += (s.h - h) * (1 - smooth(s.r, s.r + 1.2, Math.hypot(x - s.x, z - s.z)));
  return h;
}

/** Walks out from the middle of the island along `angle` to where the ground drops to `level`. */
function shoreAt(angle: number, level: number) {
  const dir = new Vector3(Math.cos(angle), 0, Math.sin(angle));
  let r = 2;
  while (r < 20 && heightAt(dir.x * r, dir.z * r) > level) r += 0.1;
  return { x: dir.x * r, z: dir.z * r, dir };
}

// The village's walking loop.
const LOOP = [
  [-6.2, 1.0],
  [-3.6, 4.2],
  [0.4, 5.2],
  [4.4, 4.3],
  [6.9, 1.4],
  [5.4, -0.9],
  [1.2, -0.6],
  [-2.8, -0.4],
].map(([x, z]) => new Vector3(x, heightAt(x, z), z));

function texture(draw: (g: CanvasRenderingContext2D, size: number) => void, size = 128) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d")!, size);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A paw print on a round white badge, for the pins over the animals and places on the island. */
function pawBadge(paw: string) {
  return texture((g, s) => {
    const k = s / 128;
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(64 * k, 64 * k, 63 * k, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = paw;
    const blob = (x: number, y: number, rx: number, ry: number, turn: number) => {
      g.beginPath();
      g.ellipse(x * k, y * k, rx * k, ry * k, turn, 0, Math.PI * 2);
      g.fill();
    };
    blob(64, 80, 24, 20, 0);
    blob(34, 57, 9.5, 12.5, -0.35);
    blob(52, 39, 9.5, 13, -0.12);
    blob(76, 39, 9.5, 13, 0.12);
    blob(94, 57, 9.5, 12.5, 0.35);
  });
}

/** The heart from AniMap's logo (components/shared/brand.tsx), for the face of the big pin. */
const heartTexture = (color: string) =>
  texture((g, s) => {
    const k = s / 128;
    g.fillStyle = color;
    g.translate(64 * k, 67 * k);
    g.scale(7.6 * k, 7.6 * k);
    g.translate(-16, -12.9);
    g.fill(new Path2D("M16 18.3c-.28 0-.55-.1-.76-.29C11.7 14.9 9.8 13.1 9.8 10.8c0-1.85 1.45-3.3 3.25-3.3 1.2 0 2.26.62 2.95 1.62.69-1 1.75-1.62 2.95-1.62 1.8 0 3.25 1.45 3.25 3.3 0 2.3-1.9 4.1-5.44 7.21-.21.19-.48.29-.76.29Z"));
  });

/** A soft round glow, for the sun, the moon and lamps. */
const glowTexture = () =>
  texture((g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.25, "rgba(255,255,255,0.55)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });

/** A bright disc with a soft rim: the face of the sun or the moon. */
const discTexture = (moon: boolean) =>
  texture((g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.42, "rgba(255,255,255,1)");
    r.addColorStop(0.5, "rgba(255,255,255,0.25)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
    if (moon) {
      g.fillStyle = "rgba(160,170,190,0.35)";
      for (const [x, y, rad] of [[0.42, 0.4, 0.07], [0.58, 0.56, 0.05], [0.5, 0.36, 0.035], [0.4, 0.58, 0.04]]) {
        g.beginPath();
        g.arc(x * s, y * s, rad * s, 0, Math.PI * 2);
        g.fill();
      }
    }
  });

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uGlowDir;
  uniform vec3 uGlowColor;
  uniform float uGlow;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = d.y > 0.0 ? mix(uHorizon, uTop, pow(clamp(d.y * 3.2, 0.0, 1.0), 0.7)) : mix(uHorizon, uGround, clamp(-d.y * 8.0, 0.0, 1.0));
    float g = max(dot(d, uGlowDir), 0.0);
    col += uGlowColor * (pow(g, 14.0) * 0.32 + pow(g, 160.0) * 0.5) * uGlow;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

/**
 * The sea as rings round the island: small facets near it, where the waves are, and wide ones out to
 * the horizon, so one mesh reaches the fog without millions of triangles.
 */
function seaGeometry() {
  const radii = [0];
  for (let r = 1.5; r < 30; r += 1.5) radii.push(r);
  radii.push(36, 44, 54, 66, 80, 100, 130, 180, 260, 400, 650, 950);
  const seg = 120;
  const at = (r: number, i: number): [number, number, number] => [Math.cos((i / seg) * Math.PI * 2) * r, 0, -Math.sin((i / seg) * Math.PI * 2) * r];
  const pos: number[] = [];
  for (let k = 0; k < radii.length - 1; k++) {
    for (let i = 0; i < seg; i++) {
      const a = at(radii[k], i);
      const b = at(radii[k], i + 1);
      const c = at(radii[k + 1], i);
      const d = at(radii[k + 1], i + 1);
      if (k > 0) pos.push(...a, ...c, ...b);
      pos.push(...b, ...c, ...d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return g;
}

/** Twinkling points: stars in the sky, fireflies over the island. */
function sparkles(positions: Float32Array, sizes: Float32Array, color: string, drift: boolean, time: { value: number }, pixel: number) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(positions, 3));
  g.setAttribute("aSize", new BufferAttribute(sizes, 1));
  const phases = new Float32Array(sizes.length).map((_, i) => (i * 2.399) % (Math.PI * 2));
  g.setAttribute("aPhase", new BufferAttribute(phases, 1));
  const material = new ShaderMaterial({
    uniforms: { uTime: time, uOpacity: { value: 0 }, uPixel: { value: pixel }, uColor: { value: new Color(color) } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixel;
      varying float vLight;
      void main() {
        vec3 p = position;
        ${drift ? "p += vec3(sin(uTime * 0.37 + aPhase) * 0.7, sin(uTime * 0.61 + aPhase * 1.7) * 0.35, cos(uTime * 0.29 + aPhase) * 0.7);" : ""}
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        ${drift ? "vLight = smoothstep(0.1, 1.0, sin(uTime * 1.6 + aPhase * 3.0) * 0.5 + 0.5);" : "vLight = 0.6 + 0.4 * sin(uTime * 1.3 + aPhase * 5.0);"}
        gl_PointSize = aSize * uPixel${drift ? " * (32.0 / -mv.z)" : ""};
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vLight;
      void main() {
        float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(uColor, a * a * uOpacity * vLight);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(g, material);
  points.frustumCulled = false;
  return { points, material };
}

type Walker = { animal: Animal; path: CatmullRomCurve3; length: number; u: number; speed: number; size: number; step: number; wag: number; lead?: Walker; lag?: number };

export function createWorld(canvas: HTMLCanvasElement, options: WorldOptions): World {
  const { variant, still, lite } = options;
  const renderer = new WebGLRenderer({ canvas, antialias: true, stencil: false });
  const pixel = Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 1.75);
  renderer.setPixelRatio(pixel);
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.5, 1600);
  const rand = seeded(20261214);
  const time = { value: 8 };
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  // Sky, fog and lights --------------------------------------------------------------------------
  const skyMaterial = keep(
    new ShaderMaterial({
      uniforms: {
        uTop: { value: new Color() },
        uHorizon: { value: new Color() },
        uGround: { value: new Color() },
        uGlowDir: { value: new Vector3() },
        uGlowColor: { value: new Color() },
        uGlow: { value: 1 },
      },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: BackSide,
      depthWrite: false,
    }),
  );
  // The sky, its stars, the sun and the moon travel with the camera, so they stay where the frame puts them.
  const heavens = new Group();
  heavens.add(new Mesh(keep(new SphereGeometry(700, 32, 16)), skyMaterial));
  scene.add(heavens);
  const skyDir = new Vector3(0, 0.2, -1).normalize();
  scene.fog = new Fog(0xffffff, 60, 300);

  const hemi = new HemisphereLight(0xffffff, 0x88aa77, 1.3);
  scene.add(hemi);
  const key = new DirectionalLight(0xffffff, 2.6);
  key.castShadow = !lite;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -18;
  key.shadow.camera.right = key.shadow.camera.top = 18;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 90;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  scene.add(key, key.target);

  const glowMap = keep(glowTexture());
  const sun = new Sprite(keep(new SpriteMaterial({ map: keep(discTexture(false)), color: "#fff3cf", fog: false, depthWrite: false, transparent: true })));
  sun.scale.setScalar(34);
  const moon = new Sprite(keep(new SpriteMaterial({ map: keep(discTexture(true)), color: "#f7f4e6", fog: false, depthWrite: false, transparent: true })));
  moon.scale.setScalar(26);
  const moonHalo = new Sprite(keep(new SpriteMaterial({ map: glowMap, color: "#b9cdf5", fog: false, depthWrite: false, transparent: true, blending: AdditiveBlending })));
  moonHalo.scale.setScalar(120);
  heavens.add(sun, moonHalo, moon);

  // Stars, most of them low in the sky, where the frame shows it.
  const starCount = lite ? 380 : 760;
  const starPos = new Float32Array(starCount * 3);
  const starSize = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    const a = rand() * Math.PI * 2;
    const y = 0.03 + Math.pow(rand(), 1.6) * 0.97;
    const r = Math.sqrt(1 - y * y);
    starPos.set([Math.cos(a) * r * 650, y * 650, Math.sin(a) * r * 650], i * 3);
    starSize[i] = 1.5 + rand() * rand() * 3.2;
  }
  const stars = sparkles(starPos, starSize, "#f4f7ff", false, time, pixel);
  stars.material.fog = false;
  keep(stars.material);
  keep(stars.points.geometry);
  heavens.add(stars.points);

  // Ground: the island and its village, merged into one mesh ------------------------------------
  const material = keep(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  const statics: BufferGeometry[] = [];
  const glows: BufferGeometry[] = [];
  const halos: Vector3[] = [];

  const ground = new PlaneGeometry(50, 42, 75, 63).rotateX(-Math.PI / 2);
  const gp = ground.getAttribute("position");
  for (let i = 0; i < gp.count; i++) gp.setY(i, heightAt(gp.getX(i), gp.getZ(i)));
  const terrain = ground.toNonIndexed();
  ground.dispose();
  terrain.deleteAttribute("uv");
  terrain.computeVertexNormals();
  {
    const p = terrain.getAttribute("position");
    const colors = new Float32Array(p.count * 3);
    const trail = new CatmullRomCurve3(LOOP, true).getSpacedPoints(160);
    const nearTrail = (x: number, z: number) => {
      let best = Infinity;
      for (let i = 0; i < trail.length - 1; i++) {
        const a = trail[i];
        const b = trail[i + 1];
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const t = MathUtils.clamp(((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz), 0, 1);
        best = Math.min(best, Math.hypot(x - a.x - abx * t, z - a.z - abz * t));
      }
      return best;
    };
    const SAND = new Color("#ecd39d");
    const SHALLOW = new Color("#d8c48e");
    const PATH = new Color("#d9bd8c");
    const GRASS = ["#7dbd5b", "#71b252", "#88c565"].map((c) => new Color(c));
    const HILL = ["#559d49", "#4b9243"].map((c) => new Color(c));
    const PEAK = new Color("#40843b");
    for (let f = 0; f < p.count; f += 3) {
      const x = (p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3;
      const y = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3;
      const z = (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3;
      const pick = (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      const c =
        y < -0.05 ? SHALLOW
        : y < 0.3 ? SAND
        : y < 1.1 && nearTrail(x, z) < 0.55 ? PATH
        : y < 1.1 ? GRASS[Math.floor(Math.abs(pick) * 3)]
        : y < 2.3 ? HILL[Math.abs(pick) > 0.5 ? 1 : 0]
        : PEAK;
      for (let v = 0; v < 3; v++) colors.set([c.r, c.g, c.b], (f + v) * 3);
    }
    terrain.setAttribute("color", new BufferAttribute(colors, 3));
  }
  statics.push(terrain);

  /** Builds a model at a spot on the island, turned `turn` about its foot. */
  const add = (model: (out: Parts) => void, x: number, z: number, turn = 0, size = 1, y = heightAt(x, z)) => {
    const out: Parts = { body: [], glow: [], lights: [] };
    model(out);
    const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, turn, 0)), new Vector3(size, size, size));
    for (const g of out.body) statics.push(g.applyMatrix4(m));
    for (const g of out.glow) glows.push(g.applyMatrix4(m));
    for (const l of out.lights) halos.push(new Vector3(...l).applyMatrix4(m));
  };

  add(shelter, SITES.shelter.x, SITES.shelter.z, SITES.shelter.turn);
  add(hut, SITES.hutA.x, SITES.hutA.z, SITES.hutA.turn);
  add(hut, SITES.hutB.x, SITES.hutB.z, SITES.hutB.turn);
  add((o) => house("#bfe3d3", "#c0583a", o), SITES.houseA.x, SITES.houseA.z, SITES.houseA.turn);
  add((o) => house("#f6dc8f", "#3d6f8e", o), SITES.houseB.x, SITES.houseB.z, SITES.houseB.turn);
  add(clinic, SITES.clinic.x, SITES.clinic.z, SITES.clinic.turn);
  const lampSpots = [[-1.8, 5.5], [2.6, 5.6], [6.4, 3.4], [-5.6, -0.5]];
  for (const [x, z] of lampSpots) add(lamp, x, z, x > 0 ? Math.PI : 0);

  // Palms along the shore, leaning out to sea, except in front of the village and at the pier.
  const pierAngle = 1.05;
  const towardCamera = Math.PI / 2 - FRAMES[variant].wide.yaw;
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + rand() * 0.15;
    const offView = Math.abs(Math.atan2(Math.sin(a - towardCamera), Math.cos(a - towardCamera)));
    if (offView < 0.5 || Math.abs(a - pierAngle) < 0.22) continue;
    const s = shoreAt(a, 0.55);
    const inland = 0.3 + rand() * 1.4;
    add((o) => palm(rand, o), s.x - s.dir.x * inland, s.z - s.dir.z * inland, Math.atan2(-s.dir.z, s.dir.x), 1.05);
  }
  for (const [x, z] of [[-1.5, -5.5], [6.2, -4.6], [-7.8, -3.8], [8.6, 3.8], [-8.4, 3.2]]) add((o) => shadeTree(rand, o), x, z, rand() * 6);
  // Bushes and flowers about the village, off the paths and building sites.
  for (let i = 0, placed = 0; i < 400 && placed < 34; i++) {
    const x = (rand() - 0.5) * 22;
    const z = (rand() - 0.5) * 16;
    const h = heightAt(x, z);
    if (h < 0.35 || h > 1.6 || sites.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + 0.4)) continue;
    if (LOOP.some((p) => Math.hypot(x - p.x, z - p.z) < 1.1)) continue;
    add((o) => bush(rand, o), x, z, rand() * 6);
    placed++;
  }
  for (let i = 0; i < 14; i++) {
    const s = shoreAt(rand() * Math.PI * 2, -0.2);
    add((o) => rock(rand, o), s.x, s.z, 0, 1, heightAt(s.x, s.z) - 0.1);
  }
  // The pier.
  const pierStart = shoreAt(pierAngle, 0.25);
  const pierTurn = Math.atan2(pierStart.dir.x, pierStart.dir.z);
  add((o) => pier(4.6, o), pierStart.x, pierStart.z, pierTurn, 1, 0);

  const ground3d = new Mesh(merge(statics), material);
  ground3d.castShadow = ground3d.receiveShadow = true;
  keep(ground3d.geometry);
  scene.add(ground3d);

  // Limestone islands out by the horizon, like Palawan's; resize() stands them where the frame wants
  // them. They are far off, so the sea in front hides their feet, but only as hazy as nearer hills.
  const karstMaterial = keep(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  karstMaterial.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <fog_fragment>",
      "#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth * 0.4));\n#endif",
    );
  };
  const karsts = Array.from({ length: 6 }, () => {
    const out: Parts = { body: [], glow: [], lights: [] };
    karst(rand, out);
    const mesh = new Mesh(keep(merge(out.body)), karstMaterial);
    mesh.rotation.y = rand() * 6;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  const windowMaterial = keep(new MeshBasicMaterial({ color: D.windows }));
  const windows = new Mesh(keep(merge(glows)), windowMaterial);
  scene.add(windows);

  const haloMaterial = keep(new SpriteMaterial({ map: glowMap, color: "#ffc561", depthWrite: false, transparent: true, blending: AdditiveBlending, opacity: 0 }));
  for (const at of halos) {
    const s = new Sprite(haloMaterial);
    s.position.copy(at);
    s.scale.setScalar(1.8);
    scene.add(s);
  }
  const lampLights = lampSpots.slice(0, lite ? 1 : 3).map(([x, z]) => {
    const l = new PointLight("#ffb257", 0, 7, 2);
    l.position.set(x, heightAt(x, z) + 1.7, z);
    scene.add(l);
    return l;
  });

  // Sea: waves near the island, flat water beyond, and lighter shallows along the shore ------------
  const waterTime = { value: 0 };
  const shallows = { value: new Color() };
  const water = keep(new MeshPhongMaterial({ color: D.water, specular: D.waterSpec, shininess: 70, flatShading: true }));
  water.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterTime;
    shader.uniforms.uShallow = shallows;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nvarying float vShallow;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec3 w = (modelMatrix * vec4(position, 1.0)).xyz;
        float calm = 1.0 - smoothstep(48.0, 74.0, length(w.xz));
        transformed.y += calm * (sin(w.x * 0.55 + uTime * 0.9) * 0.08 + cos(w.z * 0.47 + uTime * 0.7) * 0.07 + sin((w.x + w.z) * 0.9 + uTime * 1.3) * 0.035);
        // The same coastline as rawHeight(), so the shallows follow the beach.
        float a = atan(w.z, w.x);
        float coast = 10.4 + 1.0 * sin(3.0 * a + 0.6) + 0.6 * sin(5.0 * a + 1.9) + 0.35 * sin(8.0 * a + 0.3);
        vShallow = 1.0 - smoothstep(0.9, 1.5, length(vec2(w.x * 0.8, w.z)) / coast);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uShallow;\nvarying float vShallow;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uShallow, vShallow * 0.75);");
  };
  const sea = new Mesh(keep(seaGeometry()), water);
  sea.receiveShadow = true;
  scene.add(sea);

  // The boat at the end of the pier.
  const boat = new Mesh(keep(bangka()), material);
  boat.castShadow = true;
  const boatAt = new Vector3(pierStart.x + pierStart.dir.x * 4.1 + pierStart.dir.z * 1.5, 0, pierStart.z + pierStart.dir.z * 4.1 - pierStart.dir.x * 1.5);
  boat.position.copy(boatAt);
  const boatTurn = pierTurn + Math.PI / 2;
  scene.add(boat);

  // Animals --------------------------------------------------------------------------------------
  const animals: Animal[] = [];
  const keepAnimal = <T extends Animal>(a: T, size: number) => {
    a.root.scale.setScalar(size);
    a.root.traverse((o) => {
      if (o instanceof Mesh) keep(o.geometry);
    });
    animals.push(a);
    scene.add(a.root);
    return a;
  };
  const loop = new CatmullRomCurve3(LOOP, true);
  const loopLength = loop.getLength();
  const walkers: Walker[] = [];
  const walker = (animal: Animal, size: number, u: number, speed: number, more: Partial<Walker> = {}) => {
    const w: Walker = { animal: keepAnimal(animal, size), path: loop, length: loopLength, u, speed, size, step: 0, wag: 9, ...more };
    walkers.push(w);
    return w;
  };
  // A mother dog with her puppy trotting behind, and a second dog going the other way round.
  const mother = walker(dog(DOG_COATS.tan, material), 1.5, 0.08, 1.35);
  walker(dog(DOG_COATS.tan, material), 0.85, 0.05, 1.35, { lead: mother, lag: 0.03 });
  walker(dog(DOG_COATS.blackTan, material), 1.45, 0.58, 1.1);
  const hutLoop = new CatmullRomCurve3(
    Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      const x = SITES.hutA.x + Math.cos(a) * 2.0;
      const z = SITES.hutA.z + Math.sin(a) * 1.7;
      return new Vector3(x, heightAt(x, z), z);
    }),
    true,
  );
  walker(cat(CAT_COATS.orange, material), 1.5, 0.3, 0.7, { path: hutLoop, length: hutLoop.getLength(), wag: 2 });

  const sitter = keepAnimal(dog(DOG_COATS.patched, material, true), 1.45);
  sitter.root.position.set(SITES.shelter.x + 1.0, heightAt(SITES.shelter.x + 1.0, SITES.shelter.z + 2.2), SITES.shelter.z + 2.2);
  sitter.root.rotation.y = -1.25;

  const beach = shoreAt(2.55, 0.12);
  const beachDog = keepAnimal(dog(DOG_COATS.brindle, material), 1.5);
  beachDog.root.position.set(beach.x, heightAt(beach.x, beach.z), beach.z);
  beachDog.root.rotation.y = -2.2;

  const pierEnd = new Vector3(pierStart.x + pierStart.dir.x * 3.9, 0.47, pierStart.z + pierStart.dir.z * 3.9);
  const pierCat = keepAnimal(cat(CAT_COATS.tuxedo, material, true), 1.45);
  pierCat.root.position.copy(pierEnd);
  pierCat.root.rotation.y = -Math.PI / 2 - 0.5;

  const clinicDoor = new Vector3(SITES.clinic.x + 1.1, 0, SITES.clinic.z + 1.4);
  clinicDoor.y = heightAt(clinicDoor.x, clinicDoor.z);
  const clinicCat = keepAnimal(cat(CAT_COATS.gray, material, true), 1.4);
  clinicCat.root.position.copy(clinicDoor);
  clinicCat.root.rotation.y = -1.0;

  const flock = Array.from({ length: lite ? 2 : 3 }, (_, i) => {
    const b = bird(material);
    b.root.scale.setScalar(1.6);
    b.root.traverse((o) => {
      if (o instanceof Mesh) keep(o.geometry);
    });
    scene.add(b.root);
    return { ...b, radius: 9 + i * 2.6, height: 9 + i * 1.3, speed: 0.22 + i * 0.05, offset: i * 2.1 };
  });

  // Map pins -------------------------------------------------------------------------------------
  type Pin = { group: Group; ring: Mesh; ringMaterial: MeshBasicMaterial; body: MeshLambertMaterial; base: number; ground: number; i: number };
  const pins: Pin[] = [];
  const pin = (color: string, x: number, groundY: number, z: number, hover: number, size: number, badge: Texture) => {
    const group = new Group();
    const body = keep(new MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.18, flatShading: true }));
    const head = new Mesh(keep(pinGeometry(color)), body);
    head.castShadow = true;
    const face = new Mesh(keep(badgeGeometry()), keep(new MeshBasicMaterial({ map: badge, transparent: true })));
    group.add(head, face);
    group.scale.setScalar(size);
    group.position.set(x, groundY + hover, z);
    scene.add(group);
    const ringMaterial = keep(new MeshBasicMaterial({ color, transparent: true, depthWrite: false, opacity: 0 }));
    const ring = new Mesh(keep(new RingGeometry(0.42, 0.56, 40).rotateX(-Math.PI / 2)), ringMaterial);
    ring.position.set(x, groundY + 0.06, z);
    scene.add(ring);
    pins.push({ group, ring, ringMaterial, body, base: groundY + hover, ground: groundY, i: pins.length });
  };
  const badge = (color: string) => keep(pawBadge(color));
  pin(PIN.rescue, beachDog.root.position.x, beachDog.root.position.y, beachDog.root.position.z, 2.6, 1.25, badge(PIN.rescue));
  pin(PIN.shelter, SITES.shelter.x, heightAt(SITES.shelter.x, SITES.shelter.z), SITES.shelter.z, 4.3, 1.3, badge(PIN.shelter));
  pin(PIN.lost, pierEnd.x, pierEnd.y, pierEnd.z, 2.3, 1.2, badge(PIN.lost));
  pin(PIN.vet, SITES.clinic.x, heightAt(SITES.clinic.x, SITES.clinic.z), SITES.clinic.z, 3.2, 1.2, badge(PIN.vet));
  const hillTop = new Vector3(2.2, 0, -5.8);
  hillTop.y = heightAt(hillTop.x, hillTop.z);
  pin(DAY.brand, hillTop.x, hillTop.y, hillTop.z, 3.6, 2.3, keep(heartTexture("#fffcf6")));
  const brand = pins[pins.length - 1];
  // The big pin is the logo: a heart on its face and the little bird sitting on top, in the pin's color.
  const perch = new Mesh(keep(perchedBird()), brand.body);
  perch.position.set(-0.05, 1.53, 0);
  perch.scale.setScalar(0.62);
  perch.castShadow = true;
  brand.group.add(perch);

  // A few clouds drifting across the sky, above the horizon and below the top of the screen.
  const cloudMaterial = keep(new MeshLambertMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.45, flatShading: true, transparent: true, fog: false }));
  const cloudCount = lite ? 3 : 5;
  const clouds = Array.from({ length: cloudCount }, (_, i) => {
    const mesh = new Mesh(keep(cloud(rand)), cloudMaterial);
    mesh.scale.setScalar(3.2 + rand() * 1.8);
    heavens.add(mesh);
    return { mesh, x: -1.2 + ((i + 0.5) / cloudCount) * 2.4 + (rand() - 0.5) * 0.3, y: 0.15 + rand() * 0.7, speed: 0.006 + rand() * 0.006 };
  });

  const flyCount = lite ? 36 : 80;
  const flyPos = new Float32Array(flyCount * 3);
  const flySize = new Float32Array(flyCount);
  for (let i = 0; i < flyCount; i++) {
    const x = (rand() - 0.5) * 22;
    const z = (rand() - 0.5) * 17;
    flyPos.set([x, Math.max(heightAt(x, z), 0) + 0.5 + rand() * 2.4, z], i * 3);
    flySize[i] = 5 + rand() * 4;
  }
  const flies = sparkles(flyPos, flySize, "#d6ff7c", true, time, pixel);
  keep(flies.material);
  keep(flies.points.geometry);
  scene.add(flies.points);

  // Day and night --------------------------------------------------------------------------------
  let night = options.night ? 1 : 0;
  let nightGoal = night;
  const lightDir = new Vector3();
  const applyNight = () => {
    const k = night;
    const u = skyMaterial.uniforms;
    u.uTop.value.lerpColors(D.skyTop, N.skyTop, k);
    u.uHorizon.value.lerpColors(D.skyHorizon, N.skyHorizon, k);
    u.uGround.value.lerpColors(D.skyGround, N.skyGround, k);
    u.uGlowColor.value.lerpColors(D.glow, N.glow, k);
    u.uGlow.value = MathUtils.lerp(1, 0.3, k);
    u.uGlowDir.value.copy(skyDir);
    (scene.fog as Fog).color.lerpColors(D.fog, N.fog, k);
    hemi.color.lerpColors(D.hemiSky, N.hemiSky, k);
    hemi.groundColor.lerpColors(D.hemiGround, N.hemiGround, k);
    hemi.intensity = MathUtils.lerp(1.35, 0.8, k);
    key.color.lerpColors(D.key, N.key, k);
    key.intensity = MathUtils.lerp(2.5, 1.15, k);
    key.position.copy(lightDir.lerpVectors(SUN_LIGHT, MOON_LIGHT, k).normalize().multiplyScalar(45));
    water.color.lerpColors(D.water, N.water, k);
    water.specular.lerpColors(D.waterSpec, N.waterSpec, k);
    shallows.value.lerpColors(D.shallow, N.shallow, k);
    windowMaterial.color.lerpColors(D.windows, N.windows, k);
    haloMaterial.opacity = k * 0.75;
    for (const l of lampLights) l.intensity = k * 9;
    stars.material.uniforms.uOpacity.value = k;
    flies.material.uniforms.uOpacity.value = k;
    (sun.material as SpriteMaterial).opacity = 1 - k;
    (moon.material as SpriteMaterial).opacity = k;
    (moonHalo.material as SpriteMaterial).opacity = k * 0.22;
    sun.visible = k < 0.999;
    moon.visible = moonHalo.visible = k > 0.001;
    cloudMaterial.opacity = (1 - k) * 0.95;
    cloudMaterial.visible = k < 0.98;
    for (const b of flock) b.root.visible = k < 0.5;
    for (const p of pins) p.body.emissiveIntensity = MathUtils.lerp(0.18, 0.55, k);
    brand.body.color.lerpColors(D.brand, N.brand, k);
    brand.body.emissive.copy(brand.body.color);
  };
  applyNight();

  // Camera ---------------------------------------------------------------------------------------
  let frame: Frame = FRAMES[variant].wide;
  let distance = 50;
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  const placeCamera = (t: number, rest = false) => {
    const sway = still || rest ? 0 : Math.sin(t * 0.05) * 0.1;
    const yaw = frame.yaw + sway + (rest ? 0 : look.x * 0.07);
    const elev = frame.elev + (rest ? 0 : look.y * 0.03);
    camera.position.set(FOCUS.x + Math.sin(yaw) * Math.cos(elev) * distance, FOCUS.y + Math.sin(elev) * distance, FOCUS.z + Math.cos(yaw) * Math.cos(elev) * distance);
    camera.lookAt(FOCUS);
    heavens.position.copy(camera.position);
  };

  // The camera at rest, which places what the frame puts at a spot on the screen.
  const rest = new PerspectiveCamera();
  /** The direction from the resting camera through a spot on the screen (-1 to 1 each way). */
  const through = (x: number, y: number, out: Vector3) => out.set(x, y, 0.5).unproject(rest).sub(rest.position).normalize();
  /** How high the horizon is on the screen: the camera looks down by `elev`, and the lens shift moves the picture. */
  const horizonAt = () => Math.tan(frame.elev) / Math.tan(MathUtils.degToRad(frame.fov / 2)) + frame.sy;
  let cloudLow = 0;
  const cloudAt = new Vector3();
  const placeCloud = (c: (typeof clouds)[number]) => {
    // Between a little above the horizon and the top of the screen.
    through(c.x, cloudLow + c.y * (0.94 - cloudLow), cloudAt);
    c.mesh.position.copy(cloudAt).multiplyScalar(320);
    c.mesh.rotation.y = frame.yaw;
    c.mesh.visible = cloudLow < 0.8;
  };
  /** Puts the sun, moon, clouds and limestone islands where the frame wants them on the screen. */
  const placeBackdrop = () => {
    placeCamera(0, true);
    camera.updateMatrixWorld();
    rest.copy(camera);
    through(frame.sky[0], frame.sky[1], skyDir);
    if (skyDir.y < 0.04) skyDir.setY(0.04).normalize();
    for (const body of [sun, moon, moonHalo]) body.position.copy(skyDir).multiplyScalar(600);
    skyMaterial.uniforms.uGlowDir.value.copy(skyDir);
    cloudLow = horizonAt() + 0.14;
    for (const c of clouds) placeCloud(c);
    const ahead = new Vector3();
    karsts.forEach((k, i) => {
      const spot = frame.karst[i];
      k.visible = !!spot;
      if (!spot) return;
      through(spot[0], 0, ahead).setY(0).normalize();
      // Grown with distance, so each looks about the same size wherever it stands.
      k.scale.setScalar(spot[1] / 200);
      k.position.set(rest.position.x + ahead.x * spot[1], -1.5 * k.scale.x, rest.position.z + ahead.z * spot[1]);
    });
  };
  const resize = (width: number, height: number, stage?: Stage | null) => {
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    const aspect = width / height;
    const frames = FRAMES[variant];
    frame =
      stage ? onStage(frames.narrow, stage, width, height)
      : stage === null || (width >= 1024 && aspect > 1.15) ? frames.wide
      : frames.narrow;
    camera.fov = frame.fov;
    camera.aspect = aspect;
    const tan = Math.tan(MathUtils.degToRad(frame.fov / 2));
    distance = Math.max(ISLAND.w / 2 / (frame.width * tan * aspect), ISLAND.h / 2 / (frame.height * tan));
    camera.updateProjectionMatrix();
    // A lens shift moves the island across the frame without turning the camera, so the horizon stays level.
    camera.projectionMatrix.elements[8] = -frame.sx;
    camera.projectionMatrix.elements[9] = -frame.sy;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const fog = scene.fog as Fog;
    fog.near = distance + 12;
    fog.far = distance + 340;
    placeBackdrop();
    placeCamera(time.value);
    if (still) draw();
  };

  // Motion ---------------------------------------------------------------------------------------
  const sample = new Vector3();
  const tangent = new Vector3();
  const animate = (t: number, dt: number) => {
    waterTime.value = t;
    for (const w of walkers) {
      w.u = w.lead ? (w.lead.u - (w.lag ?? 0) + 1) % 1 : (w.u + (w.speed * dt) / w.length) % 1;
      w.path.getPointAt(w.u, sample);
      w.path.getTangentAt(w.u, tangent);
      w.step += (w.speed * dt * 7) / w.size;
      const swing = Math.sin(w.step) * 0.6;
      w.animal.root.position.set(sample.x, heightAt(sample.x, sample.z) + Math.abs(Math.sin(w.step)) * 0.035 * w.size, sample.z);
      w.animal.root.rotation.y = Math.atan2(-tangent.z, tangent.x);
      w.animal.legs.forEach((leg, i) => (leg.rotation.z = i < 2 ? swing : -swing));
      w.animal.tail.rotation.x = Math.sin(t * w.wag + w.u * 40) * 0.35;
    }
    sitter.tail.rotation.y = Math.sin(t * 15) * 0.45;
    if (sitter.head) sitter.head.rotation.x = Math.sin(t * 0.7) * 0.18;
    if (beachDog.head) beachDog.head.rotation.z = -0.55 + Math.sin(t * 4.2) * 0.08;
    beachDog.tail.rotation.x = Math.sin(t * 6) * 0.3;
    pierCat.tail.rotation.y = Math.sin(t * 1.3) * 0.5;
    clinicCat.tail.rotation.y = Math.sin(t * 1.1 + 2) * 0.45;
    boat.position.y = boatAt.y + Math.sin(t * 1.3) * 0.05;
    boat.rotation.set(Math.sin(t * 0.9) * 0.02, boatTurn, Math.sin(t * 1.1) * 0.035);
    for (const b of flock) {
      const a = t * b.speed + b.offset;
      b.root.position.set(1 + Math.cos(a) * b.radius, b.height + Math.sin(t * 0.8 + b.offset) * 0.6, -2 + Math.sin(a) * b.radius * 0.7);
      b.root.rotation.y = Math.atan2(-Math.cos(a) * 0.7, -Math.sin(a));
      b.wings.forEach((w, i) => (w.rotation.x = (i ? 1 : -1) * Math.sin(t * 9 + b.offset) * 0.7));
    }
    for (const c of clouds) {
      c.x += dt * c.speed;
      if (c.x > 1.4) c.x -= 2.8;
      placeCloud(c);
    }
    for (const p of pins) {
      p.group.position.y = p.base + Math.sin(t * 1.5 + p.i * 1.3) * 0.14;
      p.group.rotation.y = Math.atan2(camera.position.x - p.group.position.x, camera.position.z - p.group.position.z);
      const pulse = (t * 0.55 + p.i * 0.37) % 1;
      p.ring.scale.setScalar((1 + pulse * 2.4) * (p === brand ? 1.8 : 1.1));
      p.ringMaterial.opacity = (1 - pulse) * 0.7;
    }
  };

  // Rendering ------------------------------------------------------------------------------------
  let shown = false;
  const draw = () => {
    renderer.render(scene, camera);
    if (!shown) {
      shown = true;
      requestAnimationFrame(() => options.onReady());
    }
  };
  let last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    time.value += dt;
    if (night !== nightGoal) {
      night = nightGoal > night ? Math.min(nightGoal, night + dt / 0.9) : Math.max(nightGoal, night - dt / 0.9);
      applyNight();
    }
    look.x += (look.tx - look.x) * Math.min(1, dt * 2.5);
    look.y += (look.ty - look.y) * Math.min(1, dt * 2.5);
    animate(time.value, dt);
    placeCamera(time.value);
    draw();
  };

  const lost = (e: Event) => {
    e.preventDefault();
    renderer.setAnimationLoop(null);
    options.onLost();
  };
  canvas.addEventListener("webglcontextlost", lost);

  if (still) animate(time.value, 0);
  let active = false;
  return {
    setNight(n) {
      nightGoal = n ? 1 : 0;
      if (still) {
        night = nightGoal;
        applyNight();
        draw();
      }
    },
    resize,
    pointer(x, y) {
      look.tx = x;
      look.ty = y;
    },
    setActive(a) {
      if (still) {
        if (a) draw();
        return;
      }
      if (a === active) return;
      active = a;
      last = performance.now();
      renderer.setAnimationLoop(a ? tick : null);
    },
    dispose() {
      renderer.setAnimationLoop(null);
      canvas.removeEventListener("webglcontextlost", lost);
      for (const d of disposables) d.dispose();
      for (const a of animals) a.root.removeFromParent();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

