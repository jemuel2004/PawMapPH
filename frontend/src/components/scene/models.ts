import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Euler,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  type Material,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";

/*
 * Low-poly models for the AniMap scene, built from plain shapes so there are no files to download.
 * Each piece carries its own flat color, and the pieces of a model are merged into one geometry,
 * so a whole island draws with a single material.
 */

export type V3 = [number, number, number];

/** One colored piece of a model, moved into place. */
export function piece(geo: BufferGeometry, color: string, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  g.deleteAttribute("uv");
  g.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(...scale)));
  const c = new Color(color);
  const n = g.getAttribute("position").count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new BufferAttribute(colors, 3));
  return g;
}

/** Joins pieces (from `piece`) into one geometry. */
export function merge(parts: BufferGeometry[]) {
  const total = parts.reduce((n, p) => n + p.getAttribute("position").count, 0);
  const out = new BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const data = new Float32Array(total * 3);
    let at = 0;
    for (const p of parts) {
      const src = p.getAttribute(name).array as Float32Array;
      data.set(src, at);
      at += src.length;
    }
    out.setAttribute(name, new BufferAttribute(data, 3));
  }
  for (const p of parts) p.dispose();
  out.computeBoundingSphere();
  return out;
}

/** A model placed in the world: turned about its foot, then moved. */
export function placed(geo: BufferGeometry, x: number, y: number, z: number, turn = 0, size = 1) {
  return geo.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, turn, 0)), new Vector3(size, size, size)));
}

export const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
/** A cone whose base sits on the origin, pointing up. */
export const spike = (r: number, h: number, sides: number) => new ConeGeometry(r, h, sides).translate(0, h / 2, 0);
/** A gable roof (a triangular prism along x) whose eaves sit on the origin. */
function gable(length: number, depth: number, color: string, at: V3, turn = 0) {
  const r = depth / 1.73;
  const g = new CylinderGeometry(r, r, length, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, r / 2, 0);
  return piece(g, color, at, [0, turn, 0]);
}

/** A model's pieces: lit surfaces, surfaces that glow at night, and where a glow halo goes. */
export type Parts = { body: BufferGeometry[]; glow: BufferGeometry[]; lights: V3[] };

/** A coconut palm leaning `lean` toward +x; its crown is returned for coconuts and shading. */
export function palm(rand: () => number, out: Parts) {
  const h = 3.1 + rand() * 1.4;
  const lean = 0.35 + rand() * 0.45;
  const segs = 5;
  const bend = (t: number) => lean * t * t * h * 0.45;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const x0 = bend(t0);
    const x1 = bend(t1);
    const len = Math.hypot(x1 - x0, h / segs);
    const r = 0.16 - t0 * 0.06;
    out.body.push(piece(new CylinderGeometry(r - 0.02, r, len * 1.04, 6), i % 2 ? "#8a5f3a" : "#a0724a", [(x0 + x1) / 2, (t0 + t1) / 2 * h, 0], [0, 0, -Math.atan2(x1 - x0, h / segs)]));
  }
  const top: V3 = [bend(1), h, 0];
  const fronds = 7 + Math.floor(rand() * 2);
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + rand() * 0.4;
    const droop = 0.25 + rand() * 0.35;
    out.body.push(piece(spike(0.34, 2.0 + rand() * 0.5, 4), i % 2 ? "#3d8c45" : "#4fa653", top, [0, -a, -(Math.PI / 2 + droop)], [0.22, 1, 1]));
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    out.body.push(piece(new IcosahedronGeometry(0.13, 0), "#6b7f2e", [top[0] + Math.cos(a) * 0.16, h - 0.16, Math.sin(a) * 0.16]));
  }
}

/** A rounded shade tree, like a mango tree in a yard. */
export function shadeTree(rand: () => number, out: Parts) {
  const h = 1.1 + rand() * 0.5;
  out.body.push(piece(new CylinderGeometry(0.12, 0.17, h, 6), "#7a5434", [0, h / 2, 0]));
  const greens = ["#3f8a43", "#4b9b4a", "#5aa84f"];
  for (let i = 0; i < 3; i++) {
    const r = 0.75 + rand() * 0.35;
    out.body.push(piece(new IcosahedronGeometry(r, 0), greens[i], [(rand() - 0.5) * 0.7, h + 0.55 + i * 0.25, (rand() - 0.5) * 0.7], [rand(), rand(), 0]));
  }
}

/** A bahay kubo: a bamboo hut on stilts with a steep thatched roof. */
export function hut(out: Parts) {
  for (const [x, z] of [[-0.78, -0.62], [0.78, -0.62], [-0.78, 0.62], [0.78, 0.62]]) out.body.push(piece(box(0.13, 0.9, 0.13), "#6f5136", [x, 0.25, z]));
  out.body.push(piece(box(1.9, 0.12, 1.6), "#9c7448", [0, 0.72, 0]));
  out.body.push(piece(box(1.7, 1.0, 1.4), "#dcb77f", [0, 1.28, 0]));
  out.body.push(piece(box(1.72, 0.08, 1.42), "#b88f5b", [0, 1.05, 0]));
  out.body.push(piece(spike(1.75, 1.35, 4), "#b88a45", [0, 1.74, 0], [0, Math.PI / 4, 0], [1.12, 1, 0.98]));
  out.body.push(piece(box(0.42, 0.7, 0.05), "#6a4a2d", [0.38, 1.15, 0.72]));
  for (let i = 0; i < 3; i++) out.body.push(piece(box(0.5, 0.08, 0.22), "#8a6a43", [0.38, 0.58 - i * 0.2, 0.95 + i * 0.2]));
  out.glow.push(piece(box(0.44, 0.32, 0.05), "#ffffff", [-0.42, 1.38, 0.72]));
  out.lights.push([-0.42, 1.38, 0.9]);
}

/** A small concrete house painted a bright color, with a gable roof. */
export function house(wall: string, roof: string, out: Parts) {
  out.body.push(piece(box(1.8, 0.2, 1.5), "#c9c1b0", [0, 0.0, 0]));
  out.body.push(piece(box(1.6, 1.05, 1.3), wall, [0, 0.62, 0]));
  out.body.push(gable(1.9, 1.62, roof, [0, 1.14, 0]));
  out.body.push(piece(box(0.38, 0.66, 0.05), "#5c4a3a", [0.42, 0.43, 0.66]));
  out.glow.push(piece(box(0.42, 0.3, 0.05), "#ffffff", [-0.38, 0.7, 0.66]));
  out.lights.push([-0.38, 0.7, 0.85]);
}

/** A paw print in relief, facing +z, for signs. */
function paw(color: string, at: V3, size: number, out: BufferGeometry[]) {
  const disc = (r: number, x: number, y: number) =>
    piece(new CylinderGeometry(r * size, r * size, 0.03, 10), color, [at[0] + x * size, at[1] + y * size, at[2]], [Math.PI / 2, 0, 0], [1, 1, 0.85]);
  out.push(disc(0.11, 0, -0.04));
  for (const [x, y] of [[-0.12, 0.08], [-0.045, 0.15], [0.045, 0.15], [0.12, 0.08]]) out.push(disc(0.042, x, y));
}

/** The animal shelter: cream walls, AniMap's green roof and a paw sign by the door. */
export function shelter(out: Parts) {
  out.body.push(piece(box(3.3, 0.24, 2.3), "#c9c1b0", [0, 0.02, 0]));
  out.body.push(piece(box(3.0, 1.45, 2.0), "#f3ead8", [0, 0.86, 0]));
  out.body.push(gable(3.4, 2.4, "#1d5c4d", [0, 1.58, 0]));
  out.body.push(piece(box(0.62, 0.95, 0.06), "#b4532f", [0, 0.6, 1.02]));
  out.body.push(piece(box(0.9, 0.08, 0.5), "#d8cfbd", [0, 0.16, 1.3]));
  out.glow.push(piece(box(0.5, 0.4, 0.06), "#ffffff", [-0.95, 0.95, 1.02]));
  out.glow.push(piece(box(0.5, 0.4, 0.06), "#ffffff", [0.95, 0.95, 1.02]));
  out.lights.push([-0.95, 0.95, 1.2], [0.95, 0.95, 1.2]);
  // Sign on a post: a green board with a white paw.
  out.body.push(piece(box(0.09, 1.1, 0.09), "#6f5136", [1.95, 0.55, 1.45]));
  out.body.push(piece(box(0.8, 0.62, 0.07), "#1d5c4d", [1.95, 1.26, 1.45]));
  paw("#fffcf6", [1.95, 1.26, 1.5], 1.55, out.body);
  // A dog house beside it.
  out.body.push(piece(box(0.72, 0.5, 0.62), "#e0774f", [-2.15, 0.3, 0.8]));
  out.body.push(gable(0.8, 0.82, "#7a3e26", [-2.15, 0.55, 0.8], Math.PI / 2));
  out.body.push(piece(box(0.26, 0.3, 0.05), "#2d211a", [-2.15, 0.22, 1.12]));
}

/** The vet clinic: white walls, violet trim and a cross sign. */
export function clinic(out: Parts) {
  out.body.push(piece(box(2.0, 0.2, 1.6), "#c9c1b0", [0, 0.02, 0]));
  out.body.push(piece(box(1.8, 1.25, 1.4), "#f7f6f1", [0, 0.72, 0]));
  out.body.push(piece(box(2.05, 0.16, 1.65), "#6250d6", [0, 1.4, 0]));
  out.body.push(piece(box(0.45, 0.72, 0.05), "#4a3f8f", [0.42, 0.46, 0.71]));
  out.body.push(piece(box(0.62, 0.62, 0.05), "#ffffff", [-0.4, 1.0, 0.72]));
  out.body.push(piece(box(0.4, 0.12, 0.04), "#6250d6", [-0.4, 1.0, 0.75]));
  out.body.push(piece(box(0.12, 0.4, 0.04), "#6250d6", [-0.4, 1.0, 0.75]));
  out.glow.push(piece(box(0.4, 0.28, 0.05), "#ffffff", [-0.4, 0.52, 0.71]));
  out.lights.push([-0.4, 0.52, 0.9]);
}

/** A street lamp; the bulb glows at night. */
export function lamp(out: Parts) {
  out.body.push(piece(new CylinderGeometry(0.04, 0.06, 1.9, 6), "#3b4045", [0, 0.95, 0]));
  out.body.push(piece(box(0.4, 0.05, 0.05), "#3b4045", [0.17, 1.88, 0]));
  out.body.push(piece(box(0.18, 0.08, 0.14), "#2b2f33", [0.34, 1.84, 0]));
  out.glow.push(piece(box(0.13, 0.05, 0.1), "#ffffff", [0.34, 1.79, 0]));
  out.lights.push([0.34, 1.7, 0]);
}

export function rock(rand: () => number, out: Parts) {
  const r = 0.25 + rand() * 0.45;
  out.body.push(piece(new DodecahedronGeometry(r, 0), rand() > 0.5 ? "#9aa09b" : "#868c87", [0, r * 0.35, 0], [rand(), rand(), rand()], [1, 0.7, 1]));
}

const FLOWERS = ["#e2553e", "#f28ab0", "#f6c945", "#ffffff"];
/** A bush, often with flowers (bougainvillea and gumamela colors). */
export function bush(rand: () => number, out: Parts) {
  const r = 0.3 + rand() * 0.25;
  out.body.push(piece(new IcosahedronGeometry(r, 0), rand() > 0.5 ? "#4f9e47" : "#5fae52", [0, r * 0.75, 0], [rand(), rand(), 0]));
  if (rand() > 0.35) {
    const c = FLOWERS[Math.floor(rand() * FLOWERS.length)];
    for (let i = 0; i < 4; i++) out.body.push(piece(new IcosahedronGeometry(0.07, 0), c, [(rand() - 0.5) * r * 1.6, r * (0.8 + rand() * 0.7), (rand() - 0.5) * r * 1.6]));
  }
}

/** A tall limestone island on the horizon, like the ones in Bacuit Bay, El Nido. */
export function karst(rand: () => number, out: Parts) {
  const g = new DodecahedronGeometry(1, 1);
  const p = g.getAttribute("position");
  // Faces don't share corners here, so the roughness depends on where a corner is, not on its index.
  const seed = rand() * 100;
  const rough = (x: number, y: number, z: number) => {
    const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453;
    return 0.85 + (s - Math.floor(s)) * 0.3;
  };
  for (let i = 0; i < p.count; i++) {
    const f = rough(Math.round(p.getX(i) * 1e4) / 1e4, Math.round(p.getY(i) * 1e4) / 1e4, Math.round(p.getZ(i) * 1e4) / 1e4);
    p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f);
  }
  out.body.push(piece(g, "#5f7f5c", [0, 0, 0], [0, rand() * 6, 0], [3 + rand() * 3, 6 + rand() * 6, 3 + rand() * 2.5]));
  out.body.push(piece(new IcosahedronGeometry(1, 0), "#4d7a4a", [0, 4 + rand() * 3, 0], [rand(), rand(), 0], [2.6, 1.6, 2.4]));
}

/** A wooden pier on posts, running along +z. */
export function pier(length: number, out: Parts) {
  out.body.push(piece(box(1.0, 0.1, length), "#a47e56", [0, 0.42, length / 2]));
  for (let z = 0.3; z < length; z += 1.1) {
    for (const x of [-0.45, 0.45]) out.body.push(piece(new CylinderGeometry(0.06, 0.06, 1.4, 5), "#6b4f33", [x, -0.2, z]));
  }
}

/** A bangka: a slim outrigger boat, painted white with a blue band. */
export function bangka() {
  const hull = new BoxGeometry(2.4, 0.34, 0.5, 6, 1, 1);
  const p = hull.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const end = Math.min(1, Math.max(0, (Math.abs(x) - 0.55) / 0.65));
    p.setZ(i, p.getZ(i) * (1 - end * 0.9));
    if (p.getY(i) > 0) p.setY(i, p.getY(i) + end * end * 0.22);
  }
  const parts = [piece(hull, "#f4f1ea", [0, 0.12, 0]), piece(box(2.0, 0.07, 0.52), "#2f6fb3", [0, 0.26, 0])];
  for (const z of [-1.0, 1.0]) parts.push(piece(new CylinderGeometry(0.05, 0.05, 2.6, 6), "#d2b07a", [0, 0.02, z], [0, 0, Math.PI / 2]));
  for (const x of [-0.55, 0.55]) parts.push(piece(new CylinderGeometry(0.035, 0.035, 2.1, 5), "#b98f55", [x, 0.3, 0], [Math.PI / 2, 0, 0]));
  return merge(parts);
}

/** A fluffy cloud of a few puffs. */
export function cloud(rand: () => number) {
  const parts: BufferGeometry[] = [];
  const n = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    // Bigger puffs in the middle, all resting on one flat base.
    const r = 0.8 + 0.9 * (1 - Math.abs(i - (n - 1) / 2) / (n / 2)) + rand() * 0.3;
    parts.push(piece(new IcosahedronGeometry(r, 1), "#ffffff", [(i - (n - 1) / 2) * 1.25 + rand() * 0.3, r * 0.62 - 0.5, (rand() - 0.5) * 0.8], [0, rand() * 6, 0], [1, 0.62, 0.8]));
  }
  return merge(parts);
}

/** A map pin like AniMap's logo, with its point at the origin. */
export function pinGeometry(color: string) {
  const head = new SphereGeometry(0.42, 10, 7).translate(0, 1.09, 0);
  const tip = new ConeGeometry(0.3, 0.8, 10, 1).rotateX(Math.PI).translate(0, 0.4, 0);
  return merge([piece(head, color), piece(tip, color)]);
}

/** The round face of a pin, where its badge goes. */
export const badgeGeometry = () => new CircleGeometry(0.29, 24).translate(0, 1.09, 0.43);

/** The little bird from AniMap's logo, to sit on top of a pin: facing +x, feet at the origin, head up. */
export function perchedBird() {
  return merge([
    piece(new IcosahedronGeometry(0.2, 1), "#ffffff", [0, 0.17, 0], [0, 0, 0.28], [1.3, 0.92, 0.9]),
    piece(new IcosahedronGeometry(0.125, 1), "#ffffff", [0.2, 0.34, 0]),
    piece(spike(0.045, 0.13, 4), "#ffffff", [0.31, 0.335, 0], [0, 0, -Math.PI / 2]),
    piece(box(0.22, 0.035, 0.12), "#ffffff", [-0.31, 0.28, 0], [0, 0, -0.6]),
  ]);
}

// Animals -----------------------------------------------------------------------------------------

export type Coat = { main: string; second: string };

export const DOG_COATS: Record<string, Coat> = {
  tan: { main: "#c98a4b", second: "#f1dcc0" },
  blackTan: { main: "#2e2a27", second: "#c58a4e" },
  patched: { main: "#f2eadc", second: "#9a5a2c" },
  brindle: { main: "#6e4d30", second: "#d9b98f" },
};

export const CAT_COATS: Record<string, Coat & { eyes: string }> = {
  orange: { main: "#e39a4c", second: "#f6e1c4", eyes: "#8fc93a" },
  tuxedo: { main: "#2b2b2e", second: "#f4f1ea", eyes: "#e8c547" },
  gray: { main: "#8d9094", second: "#e7e4de", eyes: "#7ccf6a" },
};

/** An animal: one body mesh plus legs and a tail that swing about their joints. */
export type Animal = { root: Group; legs: Mesh[]; tail: Mesh; head?: Mesh };

function limb(geo: BufferGeometry, material: Material, at: V3) {
  const m = new Mesh(geo, material);
  m.position.set(...at);
  m.castShadow = true;
  return m;
}

/** An aspin (a Philippine native dog), facing +x, standing or sitting. */
export function dog(coat: Coat, material: Material, sitting = false): Animal {
  const { main, second } = coat;
  const root = new Group();
  const body: BufferGeometry[] = [];
  const legs: Mesh[] = [];
  const dark = "#1d1a18";
  if (sitting) {
    body.push(piece(box(0.5, 0.62, 0.4), main, [-0.05, 0.5, 0], [0, 0, 0.5]));
    body.push(piece(box(0.3, 0.42, 0.42), second, [0.12, 0.55, 0], [0, 0, 0.35]));
    body.push(piece(box(0.56, 0.24, 0.44), main, [-0.12, 0.12, 0]));
    for (const z of [-0.12, 0.12]) body.push(piece(box(0.11, 0.5, 0.11), main, [0.18, 0.25, z]), piece(box(0.14, 0.07, 0.14), second, [0.2, 0.03, z]));
  } else {
    body.push(piece(box(0.95, 0.4, 0.38), main, [0, 0.62, 0]));
    body.push(piece(box(0.7, 0.08, 0.3), second, [0, 0.42, 0]));
    body.push(piece(box(0.3, 0.42, 0.4), second, [0.33, 0.64, 0]));
  }
  const head = new Group();
  const hp: BufferGeometry[] = [
    piece(box(0.24, 0.32, 0.26), main, [-0.1, -0.12, 0], [0, 0, -0.35]),
    piece(box(0.36, 0.32, 0.34), main, [0.04, 0.06, 0]),
    piece(box(0.24, 0.16, 0.2), second, [0.26, -0.01, 0]),
    piece(box(0.07, 0.07, 0.09), dark, [0.39, 0.03, 0]),
    piece(box(0.04, 0.06, 0.05), dark, [0.21, 0.12, 0.1]),
    piece(box(0.04, 0.06, 0.05), dark, [0.21, 0.12, -0.1]),
    piece(spike(0.09, 0.24, 4), main, [-0.02, 0.2, 0.1], [0.25, 0, 0]),
    piece(spike(0.09, 0.24, 4), main, [-0.02, 0.2, -0.1], [-0.25, 0, 0]),
  ];
  const headMesh = new Mesh(merge(hp), material);
  headMesh.castShadow = true;
  head.add(headMesh);
  head.position.set(sitting ? 0.2 : 0.58, sitting ? 0.98 : 0.94, 0);
  root.add(head);
  const bodyMesh = new Mesh(merge(body), material);
  bodyMesh.castShadow = true;
  root.add(bodyMesh);
  if (!sitting) {
    const legGeo = () => merge([piece(box(0.12, 0.5, 0.12), main, [0, -0.25, 0]), piece(box(0.14, 0.07, 0.15), second, [0.02, -0.47, 0])]);
    for (const [x, z] of [[0.33, 0.12], [-0.36, -0.12], [0.33, -0.12], [-0.36, 0.12]]) {
      const leg = limb(legGeo(), material, [x, 0.52, z]);
      legs.push(leg);
      root.add(leg);
    }
  }
  const tail = limb(merge([piece(new CylinderGeometry(0.035, 0.06, 0.5, 5).translate(0, 0.25, 0), main)]), material, sitting ? [-0.33, 0.12, 0] : [-0.46, 0.74, 0]);
  tail.rotation.z = sitting ? 1.25 : 0.85;
  root.add(tail);
  return { root, legs, tail, head: headMesh };
}

/** A puspin (a Philippine native cat), facing +x, walking or sitting. */
export function cat(coat: Coat & { eyes: string }, material: Material, sitting = false): Animal {
  const { main, second, eyes } = coat;
  const root = new Group();
  const body: BufferGeometry[] = [];
  const legs: Mesh[] = [];
  const headAt: V3 = sitting ? [0.1, 0.72, 0] : [0.38, 0.6, 0];
  if (sitting) {
    body.push(piece(box(0.32, 0.46, 0.26), main, [-0.02, 0.34, 0], [0, 0, 0.22]));
    body.push(piece(box(0.12, 0.3, 0.2), second, [0.1, 0.36, 0], [0, 0, 0.22]));
    body.push(piece(box(0.4, 0.17, 0.3), main, [-0.07, 0.09, 0]));
    for (const z of [-0.07, 0.07]) body.push(piece(box(0.07, 0.3, 0.07), second, [0.1, 0.15, z]));
  } else {
    body.push(piece(box(0.62, 0.27, 0.26), main, [0, 0.42, 0]));
    body.push(piece(box(0.4, 0.06, 0.2), second, [0.04, 0.28, 0]));
  }
  body.push(piece(box(0.3, 0.26, 0.28), main, headAt));
  body.push(piece(box(0.08, 0.11, 0.15), second, [headAt[0] + 0.16, headAt[1] - 0.05, 0]));
  body.push(piece(box(0.03, 0.04, 0.05), "#e58a9a", [headAt[0] + 0.2, headAt[1] - 0.01, 0]));
  for (const z of [-0.075, 0.075]) {
    body.push(piece(box(0.03, 0.06, 0.05), eyes, [headAt[0] + 0.15, headAt[1] + 0.05, z]));
    body.push(piece(spike(0.075, 0.16, 3), main, [headAt[0] - 0.02, headAt[1] + 0.12, z], [z > 0 ? 0.15 : -0.15, 0, 0]));
  }
  const bodyMesh = new Mesh(merge(body), material);
  bodyMesh.castShadow = true;
  root.add(bodyMesh);
  if (!sitting) {
    for (const [x, z] of [[0.2, 0.08], [-0.22, -0.08], [0.2, -0.08], [-0.22, 0.08]]) {
      const leg = limb(merge([piece(box(0.08, 0.32, 0.08), main, [0, -0.16, 0]), piece(box(0.09, 0.05, 0.1), second, [0.01, -0.31, 0])]), material, [x, 0.32, z]);
      legs.push(leg);
      root.add(leg);
    }
  }
  const tail = limb(merge([piece(new CylinderGeometry(0.03, 0.045, 0.6, 5).translate(0, 0.3, 0), main)]), material, sitting ? [-0.2, 0.05, 0] : [-0.3, 0.5, 0]);
  tail.rotation.z = sitting ? 1.45 : 0.3;
  root.add(tail);
  return { root, legs, tail };
}

/** A small bird with flapping wings (wings are the returned meshes). */
export function bird(material: Material) {
  const root = new Group();
  const body = new Mesh(merge([piece(box(0.34, 0.1, 0.12), "#2f3a40"), piece(spike(0.04, 0.12, 4), "#f2b134", [0.2, 0, 0], [0, 0, -Math.PI / 2])]), material);
  root.add(body);
  const wings = [-1, 1].map((side) => {
    const w = new Mesh(merge([piece(box(0.2, 0.03, 0.42).translate(0, 0, side * 0.21), "#3d4a52")]), material);
    root.add(w);
    return w;
  });
  return { root, wings };
}
